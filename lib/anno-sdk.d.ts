// 从 <套件>/sdk/index.d.ts 摘录的最小类型子集（字段名与签名同原文件）。
// 只声明 main.ts 用到的接口；类型引用，不产生任何运行时代码。

export interface AnnoLogger {
  debug(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

export type AnnoDomEventName = 'click' | 'mouseenter' | 'mouseleave' | 'mousedown' | 'mouseup';

export interface AnnoDomEventPayload {
  readonly type: AnnoDomEventName;
  readonly clientX: number | null;
  readonly clientY: number | null;
  readonly button: number | null;
  readonly timestamp: number;
}

export interface AnnoElement {
  readonly id: string;
  querySelector(selector: string): Promise<AnnoElement | null>;
  querySelectorAll(selector: string): Promise<AnnoElement[]>;
  appendChild(child: AnnoElement): Promise<void>;
  remove(): Promise<void>;
  getTextContent(): Promise<string>;
  setTextContent(value: string): Promise<void>;
  getAttribute(name: string): Promise<string | null>;
  setAttribute(name: string, value: string): Promise<void>;
  removeAttribute(name: string): Promise<void>;
  addClass(name: string): Promise<void>;
  removeClass(name: string): Promise<void>;
  hasClass(name: string): Promise<boolean>;
  setStyle(property: string, value: string): Promise<void>;
  setInnerHTML(value: string): Promise<void>;
  getInnerHTML(): Promise<string>;
  addEventListener(event: AnnoDomEventName, callback: (event: AnnoDomEventPayload) => void): Promise<() => Promise<void>>;
}

export interface AnnoDOMAPI {
  getRoot(): Promise<AnnoElement>;
  createElement(tagName: string): Promise<AnnoElement>;
  querySelector(selector: string): Promise<AnnoElement | null>;
  querySelectorAll(selector: string): Promise<AnnoElement[]>;
  getBodyText(): Promise<string>;
}

export interface AnnoWebviewReadyState {
  readonly pageGeneration: number;
  readonly navigationId: string | null;
  readonly sessionId: string | null;
  readonly domSessionReady: boolean;
  readonly businessReady: boolean;
  readonly mountAllowed: boolean;
  readonly reason: 'ok' | 'no-dom-session' | 'business-not-ready' | 'disposed';
  readonly businessReadyAt: number | null;
}

export interface AnnoWebviewAPI {
  reload(): Promise<void>;
  readonly url: string;
  readonly readyState: AnnoWebviewReadyState;
  readonly dom: AnnoDOMAPI;
}

export interface AnnoMainWindowAPI {
  show(): Promise<void>;
  hide(): Promise<void>;
  isVisible(): Promise<boolean>;
  readonly webview: AnnoWebviewAPI;
}

export interface AnnoStorageAPI {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
  keys(): Promise<string[]>;
}

export type AnnoEventName =
  | 'app:ready'
  | 'window:shown'
  | 'window:hidden'
  | 'webview:reloaded'
  | 'webview:page-ready'
  | 'announcement-shell-ready'
  | 'announcement:updated'
  | 'update:state'
  | 'app:before-quit';

export interface AnnoEventsAPI {
  on(event: AnnoEventName, callback: (...args: unknown[]) => void): () => void;
  off(event: AnnoEventName, callback: (...args: unknown[]) => void): void;
  listenerCount(event: AnnoEventName): number;
}

export interface AnnoAppAPI {
  readonly version: string;
  readonly buildTime: string;
  readonly platform: 'win32' | 'linux';
  readonly isPluginDev: boolean;
  readonly channel: string;
  readonly packaged: boolean;
}

export interface AnnoAPI {
  readonly pluginId: string;
  readonly logger: AnnoLogger;
  readonly mainwindow: AnnoMainWindowAPI;
  readonly storage: AnnoStorageAPI;
  readonly events: AnnoEventsAPI;
  readonly app: AnnoAppAPI;
}
