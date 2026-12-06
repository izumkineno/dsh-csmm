/** 面板挂载入口：把 React UI 挂到 DSH 面板容器。 */

import * as React from "react";
import cssText from "../UI/styles/index.css";
import { NextApp } from "../UI/app/NextApp";
import { PanelRoot as NextPanelRoot } from "../UI/app/PanelRoot";
import type { PanelBootState } from "../UI/app/Bootstrap";
import { createPanelHost } from "../UI/data/host";
import { clientLogger } from "./logger";

export const PANEL_ID = "dsh-csmm";
export const inject = ["slots"];

interface SlotRegistration {
  name: string;
  id?: string;
  key?: string;
  order?: number;
  label?: () => string;
  registrant?: string;
}

interface SlotsService {
  inject(name: string, register: () => (() => void) | void): void;
  register(spec: SlotRegistration, component: React.ComponentType): () => void;
}

export interface ClientContext {
  slots: SlotsService;
}

let stylesInjected = false;

function ensureStyles(): void {
  if (stylesInjected || typeof document === "undefined") return;
  const style = document.createElement("style");
  style.dataset.dshCsmm = "true";
  style.textContent = cssText;
  document.head.appendChild(style);
  stylesInjected = true;
}

function PanelIcon(): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="1.5" y="2.5" width="5" height="11" rx="1" stroke="currentColor" />
      <rect x="9.5" y="2.5" width="5" height="11" rx="1" stroke="currentColor" />
    </svg>
  );
}

function PanelRoot(): React.ReactElement {
  const [host] = React.useState(() => createPanelHost());
  const [boot, setBoot] = React.useState<PanelBootState>({ status: "loading" });
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    ensureStyles();
  }, []);

  React.useEffect(() => {
    let alive = true;
    setBoot({ status: "loading" });
    host
      .snapshot({ kind: "global" })
      .then((snapshot) => {
        if (!alive) return;
        setBoot({ status: "ready", snapshot });
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setBoot({ status: "error", error });
      });
    return () => {
      alive = false;
    };
  }, [attempt, host]);

  return (
    <div style={{ height: "100%", minHeight: 0, overflow: "hidden" }}>
      <NextPanelRoot host={host} boot={boot} onRetry={() => setAttempt((value) => value + 1)}>
        <NextApp />
      </NextPanelRoot>
    </div>
  );
}

function safeRegister(name: string, register: () => (() => void) | void): () => void {
  try {
    return register() ?? (() => {});
  } catch (error) {
    clientLogger.error("client.slot_register_failed", "面板槽位注册失败", { code: "E_CLIENT_REGISTER", error, slot: name });
    return () => {};
  }
}

export function apply(ctx: ClientContext): void {
  ctx.slots.inject("sidebar.panellist", () =>
    safeRegister("sidebar.panellist", () =>
      ctx.slots.register(
        {
          name: "sidebar.panellist",
          id: PANEL_ID,
          order: 1,
          label: () => "CSMM",
          registrant: PANEL_ID,
        },
        PanelIcon,
      ),
    ),
  );

  ctx.slots.inject("main", () =>
    safeRegister("main", () =>
      ctx.slots.register({ name: "main", key: PANEL_ID, registrant: PANEL_ID }, PanelRoot),
    ),
  );
}
