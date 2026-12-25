import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tutorial } from "../../src/tutorial/Tutorial";
import { EVENTS_URL, landingPage, Permission, permissionBrowser, settle } from "./harness";

const PERMISSIONS: { permission: Permission; event: string }[] = [
	{ permission: "webcam", event: "webcam_accepted" },
	{ permission: "location", event: "location_accepted" },
	{ permission: "notification", event: "notification_accepted" },
];

const REFUSALS = ["denied", "dismissed"] as const;

const button = (permission: string): string => `<button id="allow" data-ats-permission="${permission}">Allow</button>`;

describe.each(PERMISSIONS)("data-ats-permission=\"$permission\"", ({ permission, event }) => {
	it("asks the browser within the click itself and sends nothing until the person answers", async () => {
		const browser = permissionBrowser();
		const page = landingPage(button(permission));

		page.click("#allow");

		// Browsers only accept the request while the click is being handled.
		expect(browser.requests[permission]).toHaveLength(1);

		await settle();

		expect(page.events()).toEqual([]);
		expect(page.redirect).not.toHaveBeenCalled();
	});

	it(`records ${event} once granted, then redirects`, async () => {
		const browser = permissionBrowser();
		const page = landingPage(button(permission));

		page.click("#allow");
		browser.answer(permission, "granted");
		await settle();

		expect(page.events()).toEqual([event]);
		expect(page.redirect).toHaveBeenCalledTimes(1);
	});

	it.each(REFUSALS)("records nothing and stays on the page when %s, and the person can try again", async refusal => {
		const browser = permissionBrowser();
		const page = landingPage(button(permission));

		page.click("#allow");
		browser.answer(permission, refusal);
		await settle();

		expect(page.events()).toEqual([]);
		expect(page.redirect).not.toHaveBeenCalled();

		page.click("#allow");
		browser.answer(permission, "granted");
		await settle();

		expect(page.events()).toEqual([event]);
		expect(page.redirect).toHaveBeenCalledTimes(1);
	});

	it("does not ask twice while the question is open", async () => {
		const browser = permissionBrowser();
		const page = landingPage(button(permission));

		page.click("#allow");
		page.click("#allow");
		await settle();
		page.click("#allow");
		await settle();

		expect(browser.requests[permission]).toHaveLength(1);
		expect(page.events()).toEqual([]);

		browser.answer(permission, "granted");
		await settle();

		expect(page.events()).toEqual([event]);
		expect(page.redirect).toHaveBeenCalledTimes(1);
	});

	it("is not also recorded as button_clicked, whichever child is clicked", async () => {
		const browser = permissionBrowser();
		const page = landingPage(`<a id="allow" href="https://permission.test/next" data-ats-permission="${permission}"><b><span id="label">Allow</span></b></a>`);

		page.click("#label");
		browser.answer(permission, "granted");
		await settle();

		expect(page.events()).toEqual([event]);
	});

	it("works on any element, not only on buttons and links", async () => {
		const browser = permissionBrowser();
		const page = landingPage(`<div id="allow" data-ats-permission="${permission}">Allow</div>`);

		page.click("#allow");
		browser.answer(permission, "granted");
		await settle();

		expect(page.events()).toEqual([event]);
	});

	it("blocks the link's own action, on every click", async () => {
		const browser = permissionBrowser();
		const page = landingPage(`<a id="allow" href="https://permission.test/next" data-ats-permission="${permission}">Allow</a>`);

		const firstNotCancelled = page.click("#allow");
		const secondNotCancelled = page.click("#allow");

		expect(browser.requests[permission]).toHaveLength(1);
		expect(firstNotCancelled).toBe(false);
		expect(secondNotCancelled).toBe(false);
	});

	it("does not submit the form it sits in", async () => {
		const browser = permissionBrowser();
		const page = landingPage(`<form id="form"><button id="allow" type="submit" data-ats-permission="${permission}">Allow</button></form>`);
		let submitted = false;
		document.getElementById("form").addEventListener("submit", submission => {
			submitted = true;
			submission.preventDefault();
		});

		page.click("#allow");
		browser.answer(permission, "granted");
		await settle();

		expect(submitted).toBe(false);
		expect(page.events()).toEqual([event]);
	});

	it("does not ask when the page's options leave the event out", async () => {
		const browser = permissionBrowser();
		const page = landingPage(button(permission), { eventsToExclude: [event] });

		page.click("#allow");
		await settle();

		expect(browser.requests[permission]).toHaveLength(0);
		expect(page.events()).toEqual([]);
	});

	it("does not ask again once the event is recorded", async () => {
		const browser = permissionBrowser();
		const page = landingPage(button(permission), { shouldRedirect: false });

		page.click("#allow");
		browser.answer(permission, "granted");
		await settle();
		page.click("#allow");
		await settle();

		expect(browser.requests[permission]).toHaveLength(1);
		expect(page.events()).toEqual([event]);
	});

	it("respects data-ignore", async () => {
		const browser = permissionBrowser();
		const page = landingPage(`<button id="allow" data-ats-permission="${permission}" data-ignore><span id="label">Allow</span></button>`);

		const notCancelled = page.click("#label");
		await settle();

		expect(notCancelled).toBe(true);
		expect(browser.requests[permission]).toEqual([]);
		expect(page.events()).toEqual([]);
		expect(page.redirect).not.toHaveBeenCalled();
	});

	it("is an ordinary button in a browser that does not have the permission", async () => {
		permissionBrowser({ missing: [permission] });
		const page = landingPage(button(permission));

		const notCancelled = page.click("#allow");
		await settle();

		expect(notCancelled).toBe(false);
		expect(page.events()).toEqual(["button_clicked"]);
		expect(page.redirect).toHaveBeenCalledTimes(1);
	});

	it("is an ordinary button on an insecure page, where the browser refuses without asking", async () => {
		permissionBrowser({ secure: false });
		const page = landingPage(button(permission));

		page.click("#allow");
		await settle();

		expect(page.events()).toEqual(["button_clicked"]);
		expect(page.redirect).toHaveBeenCalledTimes(1);
	});

	it("no longer asks once the library stops listening", async () => {
		const browser = permissionBrowser();
		const page = landingPage(button(permission));

		page.click("#allow");
		browser.answer(permission, "denied");
		await settle();
		page.manager.stop();
		const notCancelled = page.click("#allow");
		await settle();

		expect(notCancelled).toBe(true);
		expect(browser.requests[permission]).toHaveLength(1);
		expect(page.events()).toEqual([]);
	});

	it(`does not ask when the page triggers ${event} itself`, async () => {
		const browser = permissionBrowser();
		const page = landingPage(button(permission));

		await page.manager.trigger(event);

		expect(browser.requests[permission]).toEqual([]);
		expect(page.events()).toEqual([event]);
		expect(page.redirect).toHaveBeenCalledTimes(1);
	});
});

describe("the camera", () => {
	it("is stopped before anything is sent", async () => {
		const browser = permissionBrowser();
		const page = landingPage(button("webcam"));

		page.click("#allow");
		browser.answer("webcam", "granted");
		await settle();

		const network = vi.mocked(fetch).mock;
		const sending = network.calls.findIndex(([url]) => url === EVENTS_URL);
		expect(page.events()).toEqual(["webcam_accepted"]);
		expect(browser.cameras).toHaveLength(1);
		expect(browser.cameras[0].stop.mock.invocationCallOrder[0]).toBeLessThan(network.invocationCallOrder[sending]);
	});

	it("is not left on by a click after the event was recorded", async () => {
		const browser = permissionBrowser();
		const page = landingPage(button("webcam"), { shouldRedirect: false });

		page.click("#allow");
		browser.answer("webcam", "granted");
		await settle();
		page.click("#allow");
		await settle();

		expect(page.events()).toEqual(["webcam_accepted"]);
		expect(browser.cameras.length).toBeGreaterThan(0);
		browser.cameras.forEach(camera => expect(camera.stop).toHaveBeenCalled());
	});

	it("is asked for without the microphone", () => {
		const browser = permissionBrowser();
		const page = landingPage(button("webcam"));

		page.click("#allow");

		expect(browser.requests.webcam).toHaveLength(1);
		const constraints = browser.requests.webcam[0] as MediaStreamConstraints;
		expect(constraints.video).toBeTruthy();
		expect(constraints.audio).toBeFalsy();
	});

	it("leaves an ordinary button when the device has none, whichever child is clicked", async () => {
		const browser = permissionBrowser();
		const page = landingPage("<button id=\"allow\" data-ats-permission=\"webcam\"><span id=\"label\">Turn on camera</span></button>");

		const notCancelled = page.click("#label");
		browser.answer("webcam", "no-camera");
		await settle();

		expect(notCancelled).toBe(false);
		expect(page.events()).toEqual(["button_clicked"]);
		expect(page.redirect).toHaveBeenCalledTimes(1);
	});
});

describe("the location", () => {
	it("is never read, so it cannot be sent", async () => {
		const browser = permissionBrowser();
		const page = landingPage(button("location"));

		page.click("#allow");
		browser.answer("location", "granted");
		await settle();

		expect(page.events()).toEqual(["location_accepted"]);
		expect(browser.positionReads).toEqual([]);
	});

	it.each(["position-unavailable", "position-timeout"] as const)("counts as granted when the device does not know where it is (%s)", async answer => {
		const browser = permissionBrowser();
		const page = landingPage(button("location"));

		page.click("#allow");
		browser.answer("location", answer);
		await settle();

		expect(page.events()).toEqual(["location_accepted"]);
		expect(page.redirect).toHaveBeenCalledTimes(1);
	});
});

describe("notifications", () => {
	it("are never shown", async () => {
		const browser = permissionBrowser();
		const page = landingPage(button("notification"));

		page.click("#allow");
		browser.answer("notification", "granted");
		await settle();

		expect(page.events()).toEqual(["notification_accepted"]);
		expect(browser.notificationShown).not.toHaveBeenCalled();
	});
});

describe("the lesson", () => {
	// The manager redirects 1.2 s later when the lesson is not on screen, which
	// it never is in jsdom; that timer must not outlive the test.
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true, advanceTimeDelta: 1 });
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	const lessonPage = (permission: Permission) => {
		const lesson = vi.spyOn(Tutorial.prototype, "open").mockImplementation(() => undefined);
		return { lesson, ...landingPage(button(permission), { tutorial: true }) };
	};

	describe.each(PERMISSIONS)("about the $permission permission", ({ permission }) => {
		it("opens once it is granted, before any redirect", async () => {
			const browser = permissionBrowser();
			const page = lessonPage(permission);

			page.click("#allow");
			browser.answer(permission, "granted");
			await settle();

			expect(page.lesson).toHaveBeenCalledTimes(1);
			expect(page.lesson).toHaveBeenCalledWith(expect.objectContaining({ permissionKind: permission }));
			expect(page.redirect).not.toHaveBeenCalled();
		});

		it.each(REFUSALS)("does not open when it is %s", async refusal => {
			const browser = permissionBrowser();
			const page = lessonPage(permission);

			page.click("#allow");
			browser.answer(permission, refusal);
			await settle();

			expect(page.lesson).not.toHaveBeenCalled();
			expect(page.redirect).not.toHaveBeenCalled();
		});
	});

	it("is the ordinary button's when the device has no camera", async () => {
		const browser = permissionBrowser();
		const page = lessonPage("webcam");

		page.click("#allow");
		browser.answer("webcam", "no-camera");
		await settle();

		expect(page.lesson).toHaveBeenCalledTimes(1);
		expect(page.lesson).toHaveBeenCalledWith(expect.objectContaining({ permissionKind: null }));
	});
});

describe("elements that ask for nothing we know", () => {
	it.each([
		["an unknown permission", "<button id=\"allow\" data-ats-permission=\"microphone\">Allow</button>"],
		["an empty value", "<button id=\"allow\" data-ats-permission>Allow</button>"],
		["a value every JavaScript object has", "<button id=\"allow\" data-ats-permission=\"constructor\">Allow</button>"],
		["no attribute", "<button id=\"allow\">Allow</button>"],
	])("are ordinary buttons: %s", async (_, html) => {
		const browser = permissionBrowser();
		const page = landingPage(html);

		page.click("#allow");
		await settle();

		expect(browser.requests).toEqual({ webcam: [], location: [], notification: [] });
		expect(page.events()).toEqual(["button_clicked"]);
		expect(page.redirect).toHaveBeenCalledTimes(1);
	});
});
