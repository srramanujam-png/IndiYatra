import { useEffect } from "react";
import { useRoute, go } from "./lib/router";
import { useAuth } from "./lib/hooks";
import { SUPABASE_URL } from "./lib/supabase";
import Join from "./pages/Join.jsx";
import Player from "./pages/Player.jsx";
import SignIn from "./pages/SignIn.jsx";
import HostHome from "./pages/HostHome.jsx";
import Launch from "./pages/Launch.jsx";
import Presenter from "./pages/Presenter.jsx";
import Remote from "./pages/Remote.jsx";
import Import from "./pages/Import.jsx";
import Hosts from "./pages/Hosts.jsx";
import { Brand, Message } from "./components/ui.jsx";

const HOST_ROUTES = new Set(["host", "launch", "present", "remote", "import", "hosts"]);
const AFTER_SIGNIN = "iylive-after-signin";

export default function App() {
  const route = useRoute();
  const auth = useAuth();

  // Host pages need a signed-in, non-guest account; remember where to come back to.
  const needsSignIn = HOST_ROUTES.has(route.name) && auth.user !== undefined && (!auth.user || auth.user.is_anonymous);
  useEffect(() => {
    if (needsSignIn) {
      sessionStorage.setItem(AFTER_SIGNIN, window.location.hash);
      go("/signin");
    }
  }, [needsSignIn]);
  useEffect(() => {
    if (route.name === "signin" && auth.user && !auth.user.is_anonymous) {
      const back = sessionStorage.getItem(AFTER_SIGNIN);
      sessionStorage.removeItem(AFTER_SIGNIN);
      go(back && !back.includes("signin") ? back : "/host");
    }
  }, [route.name, auth.user]);

  if (!SUPABASE_URL) {
    return <><Brand /><Message title="Setup needed">Copy .env.example to .env and fill in the Supabase URL and key.</Message></>;
  }

  if (HOST_ROUTES.has(route.name)) {
    if (auth.loading || needsSignIn) return <><Brand /><div className="spinner" aria-label="Loading" /></>;
    if (route.name === "host") return <HostHome auth={auth} after={route.query.after} afterMode={route.query.mode} />;
    if (route.name === "launch") return <Launch auth={auth} quizId={route.id} mode={route.query.mode} after={route.query.after} />;
    if (route.name === "present") return <Presenter key={route.id} sessionId={route.id} />;
    if (route.name === "remote") return <Remote key={route.id} sessionId={route.id} />;
    if (route.name === "import") return <Import auth={auth} quizId={route.id} />;
    if (route.name === "hosts") return <Hosts auth={auth} />;
  }
  if (route.name === "signin") return <SignIn />;
  if (route.name === "play") return <Player />;
  return <Join code={route.query.code} auth={auth} />;
}
