# Linter rules for flowR

The eslint configuration for flowR and friends. For flowR's capability of linting R code see the
[linter wiki page](https://github.com/flowr-analysis/flowr/wiki/Linter), the main project lives at
<https://github.com/flowr-analysis/flowr>.

```shell
npm i -D @eagleoutice/eslint-config-flowr
```

That is the whole install: everything the configuration uses is a dependency of the package, only `eslint` stays a peer
dependency because it is the one instance that has to be shared. To register the tags below, extend the shipped TSDoc
configuration from your `tsdoc.json`:

```json
{ "extends": ["@eagleoutice/eslint-config-flowr/tsdoc.json"] }
```

## The `flowr` plugin

flowR groups its functions in helper objects (`DfEdge`, `Resolve`, `NodeId`, and friends) so that there is one obvious
entry point per topic. Two rules keep the code on those entry points, both on by default. `flowr/file-naming`
checks file names (`dataflow-graph.ts`, `1-setup.ts`, `Vertex.ts`) and keeps `*.spec.ts` files
below `test/`.

| rule | driven by | finds |
| :-- | :-- | :-- |
| `flowr/use-instead` | the `@useInstead` tag | a reference to what a helper object replaced |
| `flowr/replacement-pattern` | [`patterns.ts`](patterns.ts) | a shape of code with a helper equivalent |
| `flowr/no-semantic-widening` | the types | a value of a `__brand`ed type (`NodeId`, `BrandedIdentifier`, ...) that silently becomes a plain `string` or `number`, also within `string[]`, `Set<string>`, or `Map<string, ...>`; use `String(x)` where the meaning really ends, as `as string` counts as an unnecessary assertion |
| `flowr/no-node-id-parsing` | the types | text methods (`startsWith`, `split`, `slice`, ...) and regular expressions applied to a `NodeId`, directly or through `String(id)` and `` `${id}` `` |

Both fix in place when every name the replacement needs is already in scope, and offer an editor suggestion otherwise,
since a fixer cannot add the missing import. A type-only binding of the right name does not count.

### `flowr/use-instead`

A function that only exists to be wired into a helper object names its replacement:

```ts
/**
 * Every definition the identifier may refer to.
 * @useInstead {@link Resolve.byName}
 */
export function resolveByNameAnyType(/* ... */) { /* ... */ }
```

Every reference outside the declaring file is then reported. The tag works on a function, on a helper object, and on its
members. Never reported: the wiring inside an object literal (`byName: resolveByNameAnyType`), re-exports, and files
that declare the helper the tag points at.

Documentation is read once per TypeScript symbol, and member accesses are only inspected for PascalCase objects (the
`helperObjectPattern` option), so the rule stays cheap on large projects.

### `flowr/replacement-pattern`

Patterns are [esquery](https://github.com/estools/esquery) selectors, the language `no-restricted-syntax` uses.
To add one, append to [`patterns.ts`](patterns.ts):

```js
{
	id:         'edge-is-only-type',
	selector:   'BinaryExpression[operator="==="][left.property.name="types"]',
	capture:    { edge: 'left.object', type: 'right' },
	replace:    'DfEdge.isOnlyType({{edge}}, {{type}})',
	declaredIn: { 'left.property': 'dataflow/graph/edge' },
	message:    '`x.types === T` holds only if T is the *only* type.'
}
```

| field | |
| :-- | :-- |
| `selector` | what to match, required |
| `replace` | the replacement, required. `{{name}}` is a capture's source text, `{{name\|last}}` keeps the part behind its last dot, turning `VertexType.Use` into `Use` |
| `capture` | name to a path relative to the match |
| `declaredIn` | path to a file the node's symbol must come from, so an unrelated `types` or `tag` does not match. The declaring file itself is exempt |
| `helperIn` | path to the file the replacement's helper lives in, for a shape without a flowR symbol to pin; in a program without that file the pattern stays silent |
| `sameText` | pairs of paths that must spell the same code, esquery has no back-references |
| `message` | what to tell the reader, filled from the captures like `replace` |
| `fix` | `true` always fixes, `false` always suggests, which is right when the replacement can change type narrowing. Omitted, it fixes when the replacement is in scope |
| `id` | names the pattern in `@lintIgnore` and in the message |

The shipped set groups into families:

| family | shape it finds | helper it points at |
| :-- | :-- | :-- |
| `edge-*` | `e.types === T`, `(e.types & T) !== 0`, and the bitmask spellings around them | `DfEdge` |
| `vertex-is*`, `vertex-has-origin`, `vertex-has-any-origin` | `v.tag === VertexType.X`, `DfgVertex.isFunctionCall(v) && v.origin.includes(o)`, `[A, B].some(o => DfgVertex.hasOrigin(v, o))` | `DfgVertex` |
| `node-is*` | `n.type === RType.X`, negated and through `?.` | `RSymbol`, `RFunctionCall`, and the rest of the `R*` node objects |
| `argument-is-*`, `call-is-*`, `list-is-implicit` | a guard written out, `RFunctionCall.is(n) && n.named`, `RFunctionCall.isNamed(c) && Identifier.getName(c.functionName.content) === 'f'` (also with a set's `has`, and negated) | the narrower guard of the same object, `RFunctionCall.isNamed(c, 'f')` |
| `symbol-name-comparison*` | `symbol.content === 'name'`, which misses `pkg::name` because an identifier with a namespace is an array | `Identifier.getName` / `Identifier.matches` |
| `graph-edges-from`, `graph-edges-to` | `g.outgoingEdges(id) ?? []` / `?? NoEdges`, a fallback the total accessors already are | `edgesFrom` / `edgesTo` |
| `location-range-hop`, `location-at-node`, `accessor-undefined-guard`, `identifier-tostring-fallback` | an unwrap, a positional destructure, or an absent-value guard in front of a reader that passes `undefined` through by itself | `SourceLocation`, `Identifier` |
| `node-lexeme*`, `node-own-lexeme*`, `node-range*`, `node-own-range*`, `range-*`, `node-id-recover-name` | `x.info.fullLexeme ?? x.lexeme`, `x.info.fullRange ?? x.location` (and the reverse orders), `range?.[0]`, `idMap.get(id)?.lexeme` | `RNode.lexeme`, `RNode.ownLexeme`, `SourceRange.fromNode`, `SourceRange.ownFromNode` and the range readers, `NodeId.recoverName` |
| `unpack-arg*`, `find-named-arg*`, `call-sole-argument`, `call-called-name*`, `callee-lexeme-comparison*` | argument and callee reads written out, `lexeme` compared against a name | `RArgument.valueOf`, `RArgument.findNamed`, `RFunctionCall.soleArgument`, `calledName`, `isNamed` |
| `vertex-origin-includes`, `vertex-lacks-origin`, `vertex-has-origin-array`, `vertex-name-comparison*` | origin lists read by hand, a call compared by its spelling | `DfgVertex.hasOrigin`, `Dataflow.qualify` |
| `edge-targets`, `edge-sources`, `edge-has-type-between`, `graph-vertices-of-type`, `environment-frames` | walks over edges, vertices and environment frames spelled out | `Dataflow.targetsOf`, `Dataflow.sourcesOf`, `Dataflow.hasEdge`, `verticesOfType`, `REnvironment.frames` |
| `node-parent-walk` | a `for` loop climbing the AST with `RNode.directParent` in its update | `RNode.iterateParents` (or `RNode.findEnclosing`) |
| `built-in-id-*`, `to-built-in-*` | the `built-in:` prefix handled by hand | `NodeId.isBuiltIn`, `NodeId.toBuiltIn` |
| `remove-r-quotes`, `escape-regex`, `identifier-split`, `unique-array*`, `array-equal`, `sort-code-unit` | text, set and array chores with a helper | `RString.unquote`, `escapeRegex`, `Identifier.parse`, `uniqueArray`, `arrayEqual`, `compareByCodeUnit` |
| `some-instead-of-filter-length`, `array-sum` | a full walk where a helper does it once | `some`, `arraySum` |

A pattern is exempt in the file `declaredIn` resolves to, which is why a shape only earns a place here when the
match names a flowR symbol: without one the rule cannot tell the helper's own body apart from a call site, and
`@lintIgnore` on the declaration would be papering over that. A guard that *is* the raw comparison
(`RSymbol.is` compares `type` against `RType.Symbol`) is the case the tag is actually for.

A match inside a function named like the one the replacement calls is never reported either: that is the helper's
own body (`escapeRegex` spelling out the class it escapes), where the fix would make the helper call itself.

An own `patterns` array replaces the defaults rather than merging with them. To propose one, open an issue with the
[replacement pattern template](.github/ISSUE_TEMPLATE/replacement-pattern.yaml).

### `flowr/no-node-id-parsing`

A node id is opaque: it may be a number, a `built-in:` name, or a scoped string, and what it looks like is not
part of the contract. Reading structure out of its text is therefore reported, whether the receiver is the id itself,
`String(id)`, or `` `${id}` ``, and whether it is a string method or a regular expression:

```ts
String(id).startsWith('built-in:');  // use NodeId.isBuiltIn(id)
/-arg$/.test(String(id));            // ask the AST for the argument instead
`${id}`.split('-');                  // look at the node's info or the dataflow graph
```

Ask the AST or the dataflow graph instead (`NodeId.isBuiltIn`, `Dataflow.sourcingCalls`, the node's `info`). The check
is type-aware and keys on the `__brand` of `NodeId`, so a plain string is never reported, and neither is the file
declaring `NodeId`. `@lintIgnore no-node-id-parsing` silences it where reading the text is the point. The rule is not part of the
default configuration, enable it with `'flowr/no-node-id-parsing': 'error'`.

### Suppressing

| | silences |
| :-- | :-- |
| `// eslint-disable-next-line` | the next line, as usual |
| `@lintIgnore <ids>` | the named rules or pattern ids, all of them when given none (put the reason in the prose above it) |

A tag on a declaration covers everything below it, a header comment above the imports covers the file. The lookup is
guarded by a single string search, so files without either tag pay nothing.

## A part of unicorn

A hand-picked part of [unicorn](https://github.com/sindresorhus/eslint-plugin-unicorn) is enabled as well: the rules
naming a shape with a clearer equivalent (`prefer-includes`, `prefer-string-slice`, `no-useless-spread`, and friends),
not its opinions on naming or style. The list is in [`index.ts`](index.ts). Three are left out on purpose:

- `prefer-array-flat` rewrites `.flatMap(f => f)` on an iterator, which has no `.flat()`.
- `prefer-structured-clone` does not know that a `JSON` round-trip is sometimes the point.
- `prefer-node-protocol` is inverted: `no-restricted-imports` forbids the `node:` prefix instead, because flowR is
  bundled for the browser too, where the core modules are swapped for polyfills by their bare name (`path` to
  `path-browserify`, `fs` to `false`). A `node:` specifier matches none of those bundler keys.

## Working on it

The sources are TypeScript (`index.ts`, `patterns.ts`, `rules/*.ts`) and compile in place to the CommonJS files that
get published, so every import path a consumer uses stays what it was.

Node 24 or newer, the tests are TypeScript and run through Node's own type stripping.

```shell
npm run build      # tsc, what `prepublishOnly` runs
npm run typecheck  # sources and tests, no emit
npm test           # build, then `node --test` over the TypeScript tests
```
