import { browserFileAdapter } from './browserFileAdapter.js';

// Add the Android/React Native adapter here later; the rest of the app does not change.
const adapters = [browserFileAdapter];

export const defaultAdapter = browserFileAdapter;
export const getAdapterFor = (item) => adapters.find((adapter) => adapter.canHandle(item)) || null;
