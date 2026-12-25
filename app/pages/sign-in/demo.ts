import { isDeployMachine } from "@elements/app";
import config from "#config";
import { DEMO_USERS, DemoUser } from "#app/demo/users";

/**
 * The demo users the sign-in page draws on its card: all of them on a
 * development machine with the demo on, and none on a deploy machine,
 * whatever DEMO says. With none, the page draws no card, no demo name or
 * email and no demo password. `enabled` is config.demo.enabled unless a
 * test passes one.
 *
 * @server
 */
export function shownDemoUsers(enabled: boolean = config.demo.enabled): DemoUser[] {
  return enabled && !isDeployMachine() ? DEMO_USERS : [];
}
