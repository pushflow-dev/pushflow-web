/** Wire format of `POST /v1/sdk/batch` (see docs/api/ingestion.md). */

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type Properties = Record<string, Json | undefined>;

export interface BaseMessage {
  messageId: string;
  anonymousId: string;
  userId?: string;
  /** Proof of the user id when the workspace requires identity verification. */
  userHash?: string;
  /** Client time; the server corrects clock skew using the batch's sentAt. */
  timestamp: string;
  context: Properties;
}

export interface TrackMessage extends BaseMessage {
  type: "track";
  event: string;
  properties: Properties;
}

export interface PageMessage extends BaseMessage {
  type: "page";
  properties: Properties;
}

export interface IdentifyMessage extends BaseMessage {
  type: "identify";
  traits: Properties;
}

export type Message = TrackMessage | PageMessage | IdentifyMessage;

/** Async key-value storage: localStorage in browsers, AsyncStorage in React Native, memory in tests. */
export interface Storage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface TransportRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** Sends one batch; resolves with the HTTP status (0 for network errors), never rejects. */
export type Transport = (request: TransportRequest) => Promise<number>;
