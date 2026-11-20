// The platform-agnostic core: identity, persistent batching queue, retries, in-app theme rules. The React Native SDK
// (github.com/pushflow-dev/react-native-pushflow) has a copy in its src/core/: a change here belongs there too.
export { PushFlowClient, type ClientOptions, type Identity } from "./client.js";
export { MemoryStorage } from "./storage.js";
export { fetchTransport } from "./transport.js";
export type { IdentifyMessage, Json, Message, PageMessage, Properties, Storage, TrackMessage, Transport, TransportRequest } from "./types.js";
export { uuid } from "./uuid.js";
export {
  DEFAULT_IN_APP_THEME,
  inAppButtons,
  resolveInAppTheme,
  type InAppButton,
  type InAppButtonStyle,
  type InAppFieldValue,
  type InAppMessage,
  type InAppPalette,
  type InAppTheme,
  type InAppThemeLayers,
  type ResolvedInAppTheme,
} from "./inapp.js";
