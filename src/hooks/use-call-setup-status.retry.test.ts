import * as React from "react";
import { createRoot } from "react-dom/client";

jest.mock("../rooms", () => ({ fetchJWT: jest.fn() }));
jest.mock("./use-subscribed-status", () => ({
  subscriptionCheckWithTimeout: jest.fn(),
}));

import { fetchJWT } from "../rooms";
import { subscriptionCheckWithTimeout } from "./use-subscribed-status";
import { useCallSetupStatus } from "./use-call-setup-status";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const fetchCalls = () => (fetchJWT as jest.Mock).mock.calls.length;

const tick = (ms: number) =>
  React.act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });

test("waiting for a subscriber polls with one retry chain, stopped on unmount", async () => {
  jest.useFakeTimers();
  window.history.replaceState(null, "", "/" + "A".repeat(43));

  (fetchJWT as jest.Mock).mockRejectedValue(
    new Error("The room does not exist"),
  );
  (subscriptionCheckWithTimeout as jest.Mock).mockResolvedValue(false);

  const Probe = () => {
    useCallSetupStatus(true);
    return null;
  };

  const root = createRoot(
    document.body.appendChild(document.createElement("div")),
  );

  await React.act(async () => root.render(React.createElement(Probe)));
  const afterRender = fetchCalls();

  await tick(5_000);
  const afterFirstRetry = fetchCalls();

  React.act(() => root.unmount());
  await tick(5_000);
  await tick(5_000);
  const afterUnmount = fetchCalls();

  jest.useRealTimers();

  // one initial attempt, one retry per 5s, nothing after unmount
  expect({ afterRender, afterFirstRetry, afterUnmount }).toEqual({
    afterRender: 1,
    afterFirstRetry: 2,
    afterUnmount: 2,
  });
});
