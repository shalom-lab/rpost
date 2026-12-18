import { useEffect, useState, type ReactNode } from "react";
import { Link, Outlet } from "react-router-dom";
import { LS_GH_REPO, LS_GH_TOKEN, SETTINGS_CHANGED, probeGitHubAccess } from "./lib/github";
import { showToast } from "./lib/toast";

export default function RequireAccess({ children }: { children?: ReactNode }) {
  const [ok, setOk] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let generation = 0;
    let disposed = false;
    let sessionUnlocked = false;

    async function check(reason: "boot" | "settings" | "focus") {
      const current = ++generation;
      const already = sessionUnlocked;

      if (reason === "settings") {
        sessionUnlocked = false;
        setOk(false);
        setReady(false);
      }

      if (!already && reason !== "focus") {
        showToast("正在验证访问权限…", "info");
      }

      const result = await probeGitHubAccess();
      if (disposed || current !== generation) return;

      sessionUnlocked = result.ok;
      setOk(result.ok);
      setReady(true);

      if (!result.ok && (reason !== "focus" || already)) {
        showToast(result.message || "验证失败，请填写或更新 Token", "error");
      }
    }

    function onSettingsChanged() {
      void check("settings");
    }
    function onStorage(event: StorageEvent) {
      if (!event.key || event.key === LS_GH_REPO || event.key === LS_GH_TOKEN) {
        void check("settings");
      }
    }
    function onFocus() {
      void check("focus");
    }

    void check("boot");

    window.addEventListener(SETTINGS_CHANGED, onSettingsChanged);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    return () => {
      disposed = true;
      window.removeEventListener(SETTINGS_CHANGED, onSettingsChanged);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  if (!ready || !ok) {
    return (
      <section className="connection-page">
        <header>
          <span className="eyebrow">访问</span>
          <h1>连接后阅读</h1>
        </header>
        <p className="connection-links">
          <Link to="/settings">填写或更新 Token</Link>
        </p>
      </section>
    );
  }

  return children ?? <Outlet />;
}
