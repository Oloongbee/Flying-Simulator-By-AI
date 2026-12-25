/**
 * Lets the page paint and handle events. Unlike setTimeout, message events are not throttled to
 * once per second when the tab is hidden, so loading does not stall in the background.
 */
export function yieldToPage(): Promise<void> {
    return new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => {
            channel.port1.close();
            resolve();
        };
        channel.port2.postMessage(null);
    });
}
