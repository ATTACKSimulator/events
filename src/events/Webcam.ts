import { PermissionAnswer } from "../intefaces/IEvent";
import PermissionEvent from "./PermissionEvent";

export default class Webcam extends PermissionEvent {
	get name(): string {
		return "webcam_accepted";
	}
	protected get permission(): string {
		return "webcam";
	}
	protected get isSupported(): boolean {
		return typeof navigator.mediaDevices?.getUserMedia === "function";
	}

	async ask(): Promise<PermissionAnswer> {
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ video: true });
			stream.getTracks().forEach(track => track.stop());
			return "granted";
		} catch (e) {
			switch ((e as DOMException).name) {
			case "NotFoundError":
				return "unavailable";
			case "NotReadableError": // allowed, but another program holds the camera
				return "granted";
			default:
				return "refused";
			}
		}
	}
}
