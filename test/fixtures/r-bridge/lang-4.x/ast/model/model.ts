import type { SourceRange } from '../../../../util/range';

export interface Source { fullRange?: SourceRange, fullLexeme?: string }

export interface Base { info: Source & { id: number }, lexeme?: string, location?: SourceRange }

export const RNode = {
	directParent(node: Base, idMap: Map<number, Base>): Base | undefined {
		return idMap.get(node.info.id);
	}
};
