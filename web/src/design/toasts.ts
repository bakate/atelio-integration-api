import { createToastManager } from "reka-ui";

export const TOAST_MILLISECONDS = 5000;

export const TOAST_HOTKEY = "F8";

export type ToastKind = "success" | "waiting";

/** Where a screen shows an outcome: a toast of a kind when nothing needs reading afterwards, else in place. */
export type NoticeShownAs = ToastKind | "in place";

export type ToastData = Readonly<{ kind: ToastKind }>;

export const toastManager = createToastManager<ToastData>();

export const showToast = ({
  kind,
  message,
}: Readonly<{ kind: ToastKind; message: string }>): void => {
  toastManager.add({ description: message, data: { kind } });
};
