import { ensureJitsiApiLoaded, miniLoadExternalApi } from "./init";

describe("jitsi init", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    delete (window as any).JitsiMeetExternalApi;
  });

  it("does not emit an unhandled rejection when external_api.js fails to load before ensureJitsiApiLoaded is called", async () => {
    const unhandled = jest.fn();
    process.on("unhandledRejection", unhandled);

    try {
      void miniLoadExternalApi("8x8.vc", "", "vpaas-test");
      const script = document.head.querySelector("script");
      expect(script).not.toBeNull();
      expect(script?.src).toBe("https://8x8.vc/vpaas-test/external_api.js");

      script?.onerror?.(new Event("error"));

      // Allow microtasks and Node's unhandledRejection check to run
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(unhandled).not.toHaveBeenCalled();
      await expect(ensureJitsiApiLoaded()).rejects.toThrow(
        "Script load error: https://8x8.vc/vpaas-test/external_api.js",
      );
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("resolves ensureJitsiApiLoaded when external_api.js loads successfully", async () => {
    const fakeApi = {} as any;
    void miniLoadExternalApi("8x8.vc", "", "vpaas-test");
    const script = document.head.querySelector("script");
    expect(script).not.toBeNull();

    (window as any).JitsiMeetExternalApi = fakeApi;
    script?.onload?.(new Event("load"));

    await expect(ensureJitsiApiLoaded()).resolves.toBeUndefined();
  });
});
