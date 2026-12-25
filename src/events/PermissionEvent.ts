import IEvent, { PermissionAnswer } from "../intefaces/IEvent";
import ATSEvent from "./ATSEvent";

// Landing pages that ask for a browser permission: the element whose click
// makes the browser ask its own question. The attribute's value says for what.
export const PERMISSION_ATTRIBUTE = "data-ats-permission";

/** Recorded when the person allows what the browser asks them. */
export default abstract class PermissionEvent extends ATSEvent implements IEvent {
	abstract get name(): string;
	/** The value of data-ats-permission that asks for it. */
	protected abstract get permission(): string;
	/** Whether this browser has the function at all. */
	protected abstract get isSupported(): boolean;

	/** Shows the browser's question. Nothing of what a yes gives is used. */
	abstract ask(): Promise<PermissionAnswer>;

	get trigger(): string {
		return "click";
	}
	get source(): Window {
		return window;
	}
	get hasTypes(): boolean {
		return false;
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

	/** A page that is not secure is refused without a question: there, the element is one like any other. */
	isValid(event?: Event): boolean {
		const element = event?.target instanceof Element ? event.target.closest<HTMLElement>(`[${PERMISSION_ATTRIBUTE}]`) : null;
		return element?.getAttribute(PERMISSION_ATTRIBUTE) === this.permission
			&& this.basicValidation(element)
			&& window.isSecureContext
			&& this.isSupported;
	}
}
