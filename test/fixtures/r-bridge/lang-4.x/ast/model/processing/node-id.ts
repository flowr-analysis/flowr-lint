export type NodeId = (string | number) & { __brand?: 'node-id' };

export const NodeId = {
	isBuiltIn(id: NodeId): boolean {
		return typeof id === 'string' && id.startsWith('built-in:');
	}
};
