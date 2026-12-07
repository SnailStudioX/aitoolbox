// AI tool category is built but hidden from the public site for now.
// Re-enable: AI_ENABLED = true, then restore model files into public/models
// (see scripts/fetch-models.sh) and rebuild.
export const AI_ENABLED = false;
export const HIDDEN_CATEGORIES = AI_ENABLED ? [] : ['ai'];
export const isToolHidden = tool => HIDDEN_CATEGORIES.includes(tool.category);