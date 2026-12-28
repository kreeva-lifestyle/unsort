// Claude models in DailyWork's AI settings (owner, 28 Dec 2026: "update new
// models as per claude"). Each tier has one current model: cheapest, balanced
// and most careful. A choice saved for an older model shows, and runs, as the
// same tier's current one. The edge functions listing-ai, pricing-ai,
// product-detail, buyer-spider, costing-kinds and size-summariser keep the
// same map on the server.
export const HAIKU = 'claude-haiku-5-5';
export const SONNET = 'claude-sonnet-5-6';
export const OPUS = 'claude-opus-5-6';

const NEWER: Record<string, string> = {
  'claude-haiku-4-5': HAIKU,
  'claude-sonnet-5': SONNET, 'claude-sonnet-5-5': SONNET,
  'claude-opus-4-8': OPUS, 'claude-opus-5-5': OPUS,
};
/** A saved model id as its tier's current model; any other id is returned as it is. */
export const currentModel = (id: string): string => NEWER[id] || id;

const NAMES: Record<string, string> = {
  [HAIKU]: 'Haiku 5.5', [SONNET]: 'Sonnet 5.6', [OPUS]: 'Opus 5.6',
  'claude-haiku-4-5': 'Haiku 4.5', 'claude-sonnet-5': 'Sonnet 5', 'claude-sonnet-5-5': 'Sonnet 5.5',
  'claude-opus-4-8': 'Opus 4.8', 'claude-opus-5-5': 'Opus 5.5',
};
/** The short name of a model id, older ones included (runs saved before an update keep theirs). */
export const modelName = (id: string): string => NAMES[id] || id;
