import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { App } from "./App";

const mockEnsureJitsiApiLoaded = jest.fn<Promise<void>, []>();

jest.mock("./jitsi/init", () => ({
  ensureJitsiApiLoaded: () => mockEnsureJitsiApiLoaded(),
}));

jest.mock("./hooks/use-call-setup-status", () => ({
  useCallSetupStatus: () => ({
    roomName: "test-room",
    jwt: "test-jwt",
    onStartCall: jest.fn(),
    notice: undefined,
    isEstablishingCall: false,
    hasInitialRoom: true,
    jitsiContext: {
      firstTime: true,
      inactiveInterval: 0,
      inactiveTotal: 120,
      inactiveCount: 0,
      inactiveTimer: undefined,
    },
    isCallReady: true,
    setJwt: jest.fn(),
    setRoomName: jest.fn(),
    setJitsiContext: jest.fn(),
  }),
}));

jest.mock("./hooks/use-browser-properties", () => ({
  useBrowserProperties: () => ({
    isBrave: true,
    isMobile: false,
    isIOS: false,
    isAndroid: false,
    supportsWebRTC: true,
  }),
}));

jest.mock("./components/InCall", () => ({
  InCall: () => <div data-testid="in-call">InCall</div>,
}));

jest.mock("./components/WelcomeScreen", () => ({
  WelcomeScreen: ({
    isServiceUnavailable,
  }: {
    isServiceUnavailable?: boolean;
  }) => (
    <div data-testid="welcome-screen">
      {isServiceUnavailable ? "Service unavailable" : "Welcome"}
    </div>
  ),
}));

jest.mock("./i18n/i18next", () => ({}));

describe("App", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    mockEnsureJitsiApiLoaded.mockReset();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("renders the service unavailable screen when initial Jitsi script fails to load", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mockEnsureJitsiApiLoaded.mockRejectedValue(
      new Error("Script load error: https://8x8.vc/vpaas/external_api.js"),
    );

    try {
      await act(async () => {
        root.render(<App />);
      });

      expect(container.querySelector('[data-testid="in-call"]')).toBeNull();
      expect(
        container.querySelector('[data-testid="welcome-screen"]')?.textContent,
      ).toBe("Service unavailable");
    } finally {
      consoleError.mockRestore();
    }
  });

  it("renders InCall normally when initial Jitsi script loads", async () => {
    mockEnsureJitsiApiLoaded.mockResolvedValue(undefined);

    await act(async () => {
      root.render(<App />);
    });

    expect(container.querySelector('[data-testid="in-call"]')).not.toBeNull();
    expect(
      container.querySelector('[data-testid="welcome-screen"]'),
    ).toBeNull();
  });
});
