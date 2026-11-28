import { contextBridge } from "electron";
import { tilesAPI } from "./tiles-api";
contextBridge.exposeInMainWorld("tiles", tilesAPI);
