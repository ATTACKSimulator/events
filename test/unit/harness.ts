import { afterEach, Mock, vi } from "vitest";
import { Manager } from "../../src/Manager";
import Remote from "../../src/Remote";
import IOptions from "../../src/intefaces/IOption";
import IEventPayload from "../../src/intefaces/IEventPayload";

export const EVENTS_URL = "https://api.test/v0/client-events";

// Every page listens on window; stop the previous one so a test only sees
// the events of its own page.
const listening: Manager[] = [];
afterEach(() => {
	listening.splice(0).forEach(manager => manager.stop());
});

/**
 * A landing page as the library sees it: a campaign token in the address,
 * the given markup in the body, the network and the clipboard replaced by
 * recorders. The redirect is recorded instead of navigating away.
 */
export const landingPage = (html: string, options: Partial<IOptions> = {}) => {
	const token = "e30." + btoa(JSON.stringify({
		payload: { ats_company_id: "company", ats_instance_id: "instance" },
	})).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") + ".sig";
	window.history.replaceState(null, "", `/verify?tk=${token}`);

	document.body.innerHTML = html;

	const sent: IEventPayload[] = [];
	vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
		if (url === EVENTS_URL) {
			sent.push(JSON.parse(String(init?.body)));
			return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
		}

		return new Response("203.0.113.7", { status: 200 });
	}));

	const copied: string[] = [];
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText: vi.fn(async (text: string) => { copied.push(text); }) },
	});

	const redirect = vi.spyOn(Manager.prototype as unknown as { performRedirect: () => void }, "performRedirect")
		.mockImplementation(() => undefined);

	const manager = new Manager(new Remote("key", EVENTS_URL, false), {
		apiKey: "key",
		url: EVENTS_URL,
		source: "LP",
		redirectUrl: "https://oops.test/",
		shouldRedirect: true,
		extraPayload: {},
		...options,
	});
	manager.listen();
	listening.push(manager);

	return {
		manager,
		sent,
		copied,
		redirect,
		events: () => sent.map(payload => payload.event),
		click: (selector: string): boolean => {
			const element = document.querySelector(selector);
			if (!element) {
				throw new Error(`No element matches ${selector}`);
			}

			return element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
		},
	};
};

/**
 * Lets every pending send settle, so a test can assert that something was
 * NOT sent as well as that something was.
 */
export const settle = async (): Promise<void> => {
	for (let i = 0; i < 20; i++) {
		await new Promise(resolve => setTimeout(resolve, 0));
	}
};

export type Permission = "webcam" | "location" | "notification";
export type Answer = "granted" | "denied" | "dismissed" | "no-camera" | "position-unavailable" | "position-timeout";

// jsdom's navigator has neither of these; whatever a test adds is taken away
// again, so the next page starts from a browser that cannot ask.
const addedToNavigator: string[] = [];
const addToNavigator = (name: "mediaDevices" | "geolocation", value: unknown): void => {
	Object.defineProperty(navigator, name, { configurable: true, value });
	addedToNavigator.push(name);
};
afterEach(() => {
	addedToNavigator.splice(0).forEach(name => {
		delete navigator[name];
	});
});

// What browsers reject getUserMedia with.
const CAMERA_ERRORS: Partial<Record<Answer, [message: string, name: string]>> = {
	"denied": ["Permission denied", "NotAllowedError"],
	"dismissed": ["Permission dismissed", "NotAllowedError"],
	"no-camera": ["Requested device not found", "NotFoundError"],
};

const POSITION_ERROR_CODES = { PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
const POSITION_ERRORS: Partial<Record<Answer, number>> = {
	"denied": POSITION_ERROR_CODES.PERMISSION_DENIED,
	"dismissed": POSITION_ERROR_CODES.PERMISSION_DENIED,
	"position-unavailable": POSITION_ERROR_CODES.POSITION_UNAVAILABLE,
	"position-timeout": POSITION_ERROR_CODES.TIMEOUT,
};

/**
 * A browser that asks the person for permissions. Every question stays open
 * until the test answers it; a permission once granted is remembered, as in
 * real browsers, and granted again without a question.
 *
 * `missing` names what the browser does not have. With `secure: false` it
 * behaves like a plain-http page: no mediaDevices at all, the other two
 * refuse by themselves without asking anybody.
 *
 * Call it before landingPage().
 */
export const permissionBrowser = ({ missing = [], secure = true }: { missing?: Permission[]; secure?: boolean } = {}) => {
	const requests: Record<Permission, unknown[]> = { webcam: [], location: [], notification: [] };
	const questions: Record<Permission, ((answer: Answer) => void)[]> = { webcam: [], location: [], notification: [] };
	const granted = new Set<Permission>();

	const ask = (permission: Permission, options?: unknown): Promise<Answer> => {
		requests[permission].push(options);
		if (!secure) {
			return Promise.resolve("denied");
		}
		if (granted.has(permission)) {
			return Promise.resolve("granted");
		}

		return new Promise(resolve => questions[permission].push(resolve));
	};

	vi.stubGlobal("isSecureContext", secure);

	const cameras: { stop: Mock }[] = [];
	if (secure && !missing.includes("webcam")) {
		addToNavigator("mediaDevices", {
			getUserMedia: async (constraints: MediaStreamConstraints) => {
				const answer = await ask("webcam", constraints);
				if (answer !== "granted") {
					throw new DOMException(...CAMERA_ERRORS[answer]);
				}

				const camera = { kind: "video", stop: vi.fn() };
				cameras.push(camera);
				return { getTracks: () => [camera], getVideoTracks: () => [camera], getAudioTracks: () => [] };
			},
		});
	}

	// Whoever looks at the position is caught twice: the read is noted and it
	// throws, so nothing can be sent either.
	const positionReads: string[] = [];
	const readOf = (name: string) => ({
		enumerable: true,
		get: () => {
			positionReads.push(name);
			throw new Error(`The position was read (${name})`);
		},
	});
	if (!missing.includes("location")) {
		vi.stubGlobal("GeolocationPositionError", POSITION_ERROR_CODES);
		addToNavigator("geolocation", {
			getCurrentPosition: (success: (position: unknown) => void, failure?: (error: unknown) => void, options?: PositionOptions) => {
				void ask("location", options).then(answer => {
					if (answer === "granted") {
						success(Object.defineProperties({}, { coords: readOf("coords"), timestamp: readOf("timestamp") }));
					} else {
						failure?.({ ...POSITION_ERROR_CODES, code: POSITION_ERRORS[answer], message: answer });
					}
				});
			},
		});
	}

	const notificationShown = vi.fn();
	if (!missing.includes("notification")) {
		vi.stubGlobal("Notification", Object.assign(notificationShown, {
			permission: "default",
			requestPermission: async () => {
				const answer = await ask("notification");
				return answer === "dismissed" ? "default" : answer;
			},
		}));
	}

	return {
		requests,
		cameras,
		positionReads,
		notificationShown,
		answer: (permission: Permission, answer: Answer): void => {
			const question = questions[permission].shift();
			if (!question) {
				throw new Error(`The browser has no open question about the ${permission} permission`);
			}
			if (answer === "granted") {
				granted.add(permission);
			}

			question(answer);
		},
	};
};
