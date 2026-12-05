import { contextBridge, ipcRenderer } from "electron";

export type MagicDesktopApi = {
  getAppVersion: () => Promise<string>;
  minimize: () => Promise<void>;
  openExternal: (url: string) => Promise<boolean>;
  /** Local Baileys companion gateway (loopback). */
  getGatewayOrigin: () => Promise<string>;
};

const api: MagicDesktopApi = {
  getAppVersion: () => ipcRenderer.invoke("app:getVersion"),
  minimize: () => ipcRenderer.invoke("window:minimize"),
  openExternal: (url: string) => ipcRenderer.invoke("shell:openExternal", url),
  getGatewayOrigin: () => ipcRenderer.invoke("gateway:getOrigin"),
};

contextBridge.exposeInMainWorld("magicDesktop", api);
