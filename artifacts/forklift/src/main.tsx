import "@fontsource-variable/inter";
import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import { NotConnectedScreen, LoadingScreen } from "./auth/screens";
import { loadConfig } from "./lib/config";
import { initSupabase } from "./lib/supabase";

const root = createRoot(document.getElementById("root")!);
root.render(<LoadingScreen />);
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

void loadConfig().then((cfg) => {
  if (!cfg) return root.render(<NotConnectedScreen />);
  initSupabase(cfg);
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider><App /></AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
});
