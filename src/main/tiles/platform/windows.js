import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";

// No FFI library or native DLL is loaded on Linux.
export function loadWindowsAPI() {
  // Explicit extraResources avoid optional-dependency pruning in cross-builds.
  const bundled =
    process.resourcesPath && path.join(process.resourcesPath, "koffi");
  const koffi = createRequire(__filename)(
    bundled && existsSync(path.join(bundled, "index.js")) ? bundled : "koffi",
  );
  const user = koffi.load("user32.dll");
  const kernel = koffi.load("kernel32.dll");
  const callback = koffi.proto(
    "int __stdcall DashPTileEnum(void *hwnd, intptr_t data)",
  );
  const POINT = koffi.struct("DashPTilePoint", { x: "long", y: "long" });
  return {
    address: (pointer) => (pointer == null ? 0n : koffi.address(pointer)),
    find: user.func("void * __stdcall FindWindowW(str16 cls, str16 title)"),
    child: user.func(
      "void * __stdcall FindWindowExW(void *parent, void *after, str16 cls, str16 title)",
    ),
    enumerate: user.func("__stdcall", "EnumWindows", "int", [
      koffi.pointer(callback),
      "intptr_t",
    ]),
    message: user.func(
      "intptr_t __stdcall SendMessageTimeoutW(void *hwnd, uint32_t msg, uintptr_t wp, intptr_t lp, uint32_t flags, uint32_t timeout, _Out_ uintptr_t *result)",
    ),
    parent: user.func("void * __stdcall SetParent(void *child, void *parent)"),
    getParent: user.func("void * __stdcall GetParent(void *hwnd)"),
    valid: user.func("int __stdcall IsWindow(void *hwnd)"),
    style: user.func(
      "intptr_t __stdcall GetWindowLongPtrW(void *hwnd, int index)",
    ),
    setStyle: user.func(
      "intptr_t __stdcall SetWindowLongPtrW(void *hwnd, int index, intptr_t value)",
    ),
    position: user.func(
      "int __stdcall SetWindowPos(void *hwnd, void *after, int x, int y, int width, int height, uint32_t flags)",
    ),
    screenToClient: user.func("__stdcall", "ScreenToClient", "int", [
      "void *",
      koffi.inout(koffi.pointer(POINT)),
    ]),
    clearError: kernel.func("void __stdcall SetLastError(uint32_t error)"),
    error: kernel.func("uint32_t __stdcall GetLastError()"),
  };
}
export function findWorker(api) {
  const progman = api.find("Progman", null);
  if (!progman) return null;
  let worker = null;
  const search = () => {
    api.enumerate((top) => {
      if (api.child(top, null, "SHELLDLL_DefView", null))
        worker = api.child(null, top, "WorkerW", null);
      return worker ? 0 : 1;
    }, 0);
    // Windows 11 can put WorkerW inside Progman instead of beside it.
    return worker || api.child(progman, null, "WorkerW", null);
  };
  if (search()) return worker || api.child(progman, null, "WorkerW", null);
  api.message(progman, 0x052c, 0x0d, 1, 0, 1000, [0]);
  if (search()) return worker || api.child(progman, null, "WorkerW", null);
  api.message(progman, 0x052c, 0, 0, 0, 1000, [0]);
  return search();
}
export function createWindowsLayer(report, suppliedAPI) {
  const api = suppliedAPI ?? loadWindowsAPI();
  const original = new Map();
  let worker = null;
  return {
    attach(buffer, rectangle, editing) {
      const hwnd =
        buffer.length === 8
          ? buffer.readBigUInt64LE()
          : BigInt(buffer.readUInt32LE());
      if (!api.valid(hwnd)) return false;
      if (!original.has(hwnd))
        original.set(hwnd, {
          style: BigInt(api.style(hwnd, -16)),
          extended: BigInt(api.style(hwnd, -20)),
        });
      const saved = original.get(hwnd);
      try {
        worker = findWorker(api);
        if (!worker || !api.valid(worker))
          throw new Error("Explorer's desktop WorkerW was not found");
        const parent = editing ? null : worker;
        api.setStyle(
          hwnd,
          -16,
          editing
            ? (saved.style & ~0x40000000n) | 0x80000000n
            : (saved.style & ~0x80000000n) | 0x40000000n,
        );
        // Keep Electron's layered-window transparency flags intact.
        api.setStyle(
          hwnd,
          -20,
          (saved.extended & ~0x40000n & ~0x08000000n) |
            0x80n |
            (editing ? 0n : 0x08000000n),
        );
        const currentParent = api.getParent(hwnd);
        const sameParent = api.address
          ? api.address(currentParent) === api.address(parent)
          : currentParent === parent;
        if (!sameParent) {
          api.clearError(0);
          api.parent(hwnd, parent);
          if (api.error()) throw new Error(`SetParent failed (${api.error()})`);
        }
        const point = { x: rectangle.x, y: rectangle.y };
        if (parent) api.screenToClient(parent, point);
        if (
          !api.position(
            hwnd,
            editing ? -1n : 1n,
            point.x,
            point.y,
            rectangle.width,
            rectangle.height,
            0x0010 | 0x0020 | 0x0040,
          )
        )
          throw new Error("SetWindowPos failed");
        return true;
      } catch (error) {
        api.parent(hwnd, null);
        api.setStyle(hwnd, -16, saved.style);
        api.setStyle(
          hwnd,
          -20,
          (saved.extended & ~0x40000n & ~0x08000000n) |
            0x80n |
            (editing ? 0n : 0x08000000n),
        );
        api.position(
          hwnd,
          1n,
          rectangle.x,
          rectangle.y,
          rectangle.width,
          rectangle.height,
          0x0010 | 0x0040,
        );
        report(
          `Desktop attachment failed; the tile is using bottom-most fallback. ${error.message}`,
        );
        return false;
      }
    },
    valid(buffer) {
      const hwnd =
        buffer.length === 8
          ? buffer.readBigUInt64LE()
          : BigInt(buffer.readUInt32LE());
      return Boolean(api.valid(hwnd));
    },
    forget(buffer) {
      original.delete(
        buffer.length === 8
          ? buffer.readBigUInt64LE()
          : BigInt(buffer.readUInt32LE()),
      );
    },
  };
}
