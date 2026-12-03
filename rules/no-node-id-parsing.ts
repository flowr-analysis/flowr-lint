import type { Rule } from 'eslint';
import type { Node } from 'estree';
import type { TsType, TsTypeChecker } from './ts-types';
import { suppressed, typeServices } from './util';

/* ts.TypeFlags, spelled out to keep typescript out of the dependencies */
const UndefinedFlag = 1 << 15;
const NullFlag = 1 << 16;

const BrandProperty = '__brand';
const NodeIdBrand = 'node-id';
/** the file declaring `NodeId`, where reading an id apart is the point */
const DeclaringFile = 'ast/model/processing/node-id';

/** the string methods that inspect or cut up text */
const TextMethods: ReadonlySet<string> = new Set([
	'includes', 'startsWith', 'endsWith', 'split', 'indexOf', 'lastIndexOf', 'match', 'matchAll', 'search',
	'slice', 'substring', 'replace', 'replaceAll', 'at', 'charAt'
]);
const RegexMethods: ReadonlySet<string> = new Set(['test', 'exec']);

function membersOf(type: TsType): readonly TsType[] {
	return (type.isUnion() ? type.types : [type]).filter(t => (t.flags & (UndefinedFlag | NullFlag)) === 0);
}

/**
 * Whether every member of the type carries the brand of `NodeId`, `{ __brand?: 'node-id' }`. A value that may be other
 * text as well (`string | NodeId`, the text a printer escapes) is no id taken apart.
 */
function isNodeId(type: TsType, node: unknown, checker: TsTypeChecker): boolean {
	const members = membersOf(type);
	return members.length > 0 && members.every(member => {
		const brand = checker.getPropertyOfType(member, BrandProperty);
		return brand !== undefined && membersOf(checker.getTypeOfSymbolAtLocation(brand, node)).some(t => t.value === NodeIdBrand);
	});
}

/** The `x` of `String(x)` and `` `${x}` ``, and `x` itself otherwise. */
function innerOf(node: Node): Node {
	if(node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'String' && node.arguments.length === 1 && node.arguments[0].type !== 'SpreadElement') {
		return node.arguments[0];
	} else if(node.type === 'TemplateLiteral' && node.expressions.length === 1 && node.quasis.every(q => q.value.raw === '')) {
		return node.expressions[0];
	}
	return node;
}

const rule: Rule.RuleModule = {
	meta: {
		type:     'problem',
		docs:     { description: 'a node id is opaque, its text must not be taken apart' },
		messages: {
			parsing: 'Node ids are opaque. Ask the AST or the dataflow graph (e.g. `NodeId.isBuiltIn`, `Dataflow.sourcingCalls`, the node\'s `info`) instead of parsing the id.'
		},
		schema: []
	},
	create(context) {
		const services = typeServices(context);
		if(!services || context.filename.replaceAll('\\', '/').includes(DeclaringFile)) {
			return {};
		}
		const checker = services.program.getTypeChecker();
		const tsNodes = services.esTreeNodeToTSNodeMap;
		const holdsId = (node: Node): boolean => {
			const inner = innerOf(node);
			const tsNode = tsNodes.get(inner);
			return isNodeId(checker.getTypeAtLocation(tsNode), tsNode, checker);
		};
		/** whether the receiver is a regular expression, a literal or a value of type `RegExp` */
		function isRegExp(receiver: Node): boolean {
			if(receiver.type === 'Literal') {
				return 'regex' in receiver;
			} else if(receiver.type === 'Super') {
				return false;
			}
			return checker.getTypeAtLocation(tsNodes.get(receiver)).getSymbol()?.getName() === 'RegExp';
		}
		return {
			CallExpression(node) {
				const callee = node.callee;
				if(callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') {
					return;
				}
				const method = callee.property.name;
				const argument = node.arguments[0];
				const parsed = TextMethods.has(method) && callee.object.type !== 'Super' && holdsId(callee.object)
					|| RegexMethods.has(method) && argument !== undefined && argument.type !== 'SpreadElement' && holdsId(argument) && isRegExp(callee.object);
				if(parsed && !suppressed(context, node as Rule.Node, ['no-node-id-parsing'])) {
					context.report({ node, messageId: 'parsing' });
				}
			}
		};
	}
};

export = rule;
