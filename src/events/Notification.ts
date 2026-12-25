import { PermissionAnswer } from "../intefaces/IEvent";
import PermissionEvent from "./PermissionEvent";

export default class Notification extends PermissionEvent {
	get name(): string {
		return "notification_accepted";
	}
	protected get permission(): string {
		return "notification";
	}
	protected get isSupported(): boolean {
		return typeof window.Notification?.requestPermission === "function";
	}

	async ask(): Promise<PermissionAnswer> {
		return await window.Notification.requestPermission() === "granted" ? "granted" : "refused";
	}
}
