import { PermissionAnswer } from "../intefaces/IEvent";
import PermissionEvent from "./PermissionEvent";

// GeolocationPositionError.PERMISSION_DENIED
const DENIED = 1;
const POSITION_TIMEOUT_MS = 5000;

export default class Location extends PermissionEvent {
	get name(): string {
		return "location_accepted";
	}
	protected get permission(): string {
		return "location";
	}
	protected get isSupported(): boolean {
		return typeof navigator.geolocation?.getCurrentPosition === "function";
	}

	ask(): Promise<PermissionAnswer> {
		return new Promise(resolve => navigator.geolocation.getCurrentPosition(
			() => resolve("granted"),
			// any other error: allowed, but the device does not know where it is
			error => resolve(error.code === DENIED ? "refused" : "granted"),
			{ maximumAge: Infinity, timeout: POSITION_TIMEOUT_MS },
		));
	}
}
