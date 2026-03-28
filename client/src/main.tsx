import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CampaignSelectScreen } from "./components/CampaignSelectScreen";
import { GameScreen } from "./components/GameScreen";
import { SettingsScreen } from "./components/SettingsScreen";
import { useGameStore } from "./components/gameStore";
import "./index.css";

const queryClient = new QueryClient();

function App() {
  const [pathname, setPathname] = useState(window.location.pathname);
  const currentScreen = useGameStore((state) => state.currentScreen);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  if (pathname === "/settings") {
    return <SettingsScreen />;
  }

  if (currentScreen === "campaign-select") {
    return <CampaignSelectScreen />;
  }

  return <GameScreen />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>
);
