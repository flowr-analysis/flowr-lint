export enum VertexType { Use = 'use', FunctionCall = 'fcall' }

export interface Vertex { tag: VertexType, origin: string[], name: string }

export const DfgVertex = {
	isUse(vertex?: Vertex): vertex is Vertex {
		return vertex?.tag === VertexType.Use;
	},
	isFunctionCall(vertex?: Vertex): vertex is Vertex {
		return vertex?.tag === VertexType.FunctionCall;
	},
	hasOrigin(vertex: Vertex | undefined, origin: string): boolean {
		return DfgVertex.isFunctionCall(vertex) && vertex.origin.includes(origin);
	},
	hasAnyOrigin(vertex: Vertex | undefined, origins: readonly string[]): boolean {
		return origins.some(o => DfgVertex.hasOrigin(vertex, o));
	}
};
