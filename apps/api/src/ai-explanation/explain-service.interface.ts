export const EXPLAIN_SERVICE = Symbol('EXPLAIN_SERVICE');

export interface ExplainService {
  explain(analysis: Record<string, unknown>): Promise<string>;
}
