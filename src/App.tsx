import { css } from "@emotion/react";
import React from "react";
import { GlobalStyles } from "./components/GlobalStyles";
import { InCall } from "./components/InCall";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { useBrowserProperties } from "./hooks/use-browser-properties";
import { useCallSetupStatus } from "./hooks/use-call-setup-status";
import { useParams } from "./hooks/use-params";
import { ensureJitsiApiLoaded } from "./jitsi/init";
import { reportAction } from "./lib";

import "./i18n/i18next";
import { useEffect } from "react";

const styles = {
  container: css({
    position: "fixed",
    top: "0",
    bottom: "0",
    right: "0",
    left: "0",
    overflowY: "auto",
    WebkitOverflowScrolling: "touch",
  }),
};

export const App = () => {
  const params = useParams();

  const {
    roomName,
    jwt,
    onStartCall,
    notice,
    isEstablishingCall,
    hasInitialRoom,
    jitsiContext,
    isCallReady,
    setJwt,
    setRoomName,
    setJitsiContext,
  } = useCallSetupStatus(params.isCreate);

  const browserProps = useBrowserProperties();

  const [isServiceUnavailable, setIsServiceUnavailable] = React.useState(false);
  useEffect(() => {
    let cancelled = false;
    ensureJitsiApiLoaded().catch((error) => {
      console.error(error);
      if (!cancelled) {
        setIsServiceUnavailable(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [welcomeGraceElapsed, setWelcomeGraceElapsed] = React.useState(false);
  useEffect(() => {
    if (!hasInitialRoom) {
      return;
    }
    const id = setTimeout(() => setWelcomeGraceElapsed(true), 750);
    return () => clearTimeout(id);
  }, [hasInitialRoom]);

  // If there's an initial room and the call isn't ready yet, wait briefly before
  // showing the welcome screen with the progress indication to avoid flashing it
  // while the jwt is fetched.
  const showWelcomeScreen =
    isServiceUnavailable ||
    (!isCallReady && (!hasInitialRoom || welcomeGraceElapsed));
  console.log("showWelcomeScreen", {
    showWelcomeScreen,
    isCallReady,
    hasInitialRoom,
    welcomeGraceElapsed,
    notice,
  });

  if (isCallReady && params.isCreateOnly) {
    reportAction("closing window as requested", params);
    window.close();
  }

  const initRouteTranscriptId = () => {
    const match = window.location.pathname.match(
      /^\/transcript-([a-z0-9]{50})$/,
    );
    if (match) {
      return match[1];
    }
  };
  const [routeTranscriptId, setRouteTranscriptId] = React.useState<
    string | undefined
  >(initRouteTranscriptId);
  const onRouterStatePushed = () => {
    setRouteTranscriptId(initRouteTranscriptId());
  };
  useEffect(() => {
    const onPopstate = onRouterStatePushed;
    window.addEventListener("popstate", onPopstate);
    return () => {
      window.removeEventListener("popstate", onPopstate);
    };
  });

  return (
    <React.Fragment>
      <GlobalStyles />
      <div css={styles.container}>
        {!routeTranscriptId && !isServiceUnavailable && isCallReady && (
          <InCall
            roomName={roomName ?? ""}
            jwt={jwt ?? ""}
            isMobile={browserProps.isMobile}
            isCallReady={isCallReady}
            jitsiContext={jitsiContext}
          />
        )}
        {showWelcomeScreen && (
          <WelcomeScreen
            onStartCall={onStartCall}
            notice={notice}
            disabled={isEstablishingCall}
            hasInitialRoomName={hasInitialRoom}
            browser={browserProps}
            setJwt={setJwt}
            setRoomName={setRoomName}
            jitsiContext={jitsiContext}
            setJitsiContext={setJitsiContext}
            onRouterStatePushed={onRouterStatePushed}
            displayTranscriptId={routeTranscriptId}
            isServiceUnavailable={isServiceUnavailable}
          />
        )}
      </div>
    </React.Fragment>
  );
};
