import IEvent from "../intefaces/IEvent";
import ATSEvent from "./ATSEvent";
import { COPY_COMMAND_ATTRIBUTE } from "./CommandCopied";
import { CONSENT_ATTRIBUTE } from "./ConsentGranted";
import Location from "./Location";
import Notification from "./Notification";
import Webcam from "./Webcam";

// Elements that record an event of their own; a click on them is not also a
// button_clicked.
const OWN_EVENT_SELECTOR = [COPY_COMMAND_ATTRIBUTE, CONSENT_ATTRIBUTE].map(attribute => `[${attribute}]`).join(", ");
// The same, where the browser can ask the person; elsewhere they are plain buttons.
const PERMISSION_EVENTS = [new Webcam(), new Location(), new Notification()];

export default class Click extends ATSEvent implements IEvent {
	get trigger(): string {
		return "click";
	}
	get source(): Window {
		return window;
	}
	get name(): string {
		return "button_clicked";
	}
	get hasTypes(): boolean {
		return true;
	}
	get redirectOnFinish(): boolean {
		return true;
	}
	get isBlocking(): boolean {
		return true;
	}
	get allowMultiple(): boolean {
		return false; 
	}

	isValid(event: Event): boolean {
		if (event?.target instanceof Element && event.target.closest(OWN_EVENT_SELECTOR)) {
			return false;
		}

		if (PERMISSION_EVENTS.some(permissionEvent => permissionEvent.isValid(event))) {
			return false;
		}

		if (event?.target instanceof HTMLAnchorElement) {
			return this.validateAnchor(event.target);
		}
		

		if (event?.target instanceof HTMLButtonElement) {
			return this.validateButton(event.target);
		}

		// check if parents are anchor or button
		let element = event.target as HTMLElement;
		let limit = 10;
		while (element.parentElement && limit > 0) {
			if (element.parentElement instanceof HTMLAnchorElement) {
				return this.validateAnchor(element.parentElement);
			}
			if (element.parentElement instanceof HTMLButtonElement) {
				return this.validateButton(element.parentElement);
			}
			element = element.parentElement;
			limit--;
		}

		return false;
	}

	private validateAnchor(element: HTMLElement): boolean {
		return this.basicValidation(element);
	}

	private validateButton(element: HTMLElement): boolean {
		if (!this.basicValidation(element) || (element.hasAttribute("type") && element.getAttribute("type") === "submit")) {
			return false;
		}
			
		return true;
	}

}
