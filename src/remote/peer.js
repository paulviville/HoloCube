/**
 * WebRTC peer setup through the RemoteRenderer signaling server (SSE + POST, see RemoteRenderer/server.mjs).
 * A room has one renderer and any number of clients. Each client creates a DataChannel and an offer;
 * the renderer keeps one peer connection per client. ICE is not trickled: each side waits for
 * candidate gathering to finish and sends one complete SDP.
 */

const gathered = (conn) => new Promise((resolve) => {
	if (conn.iceGatheringState === "complete") return resolve();
	conn.addEventListener("icegatheringstatechange", () => { if (conn.iceGatheringState === "complete") resolve(); });
	setTimeout(resolve, 3000); // don't wait forever on unreachable STUN servers
});

function openSignaling(signalUrl, room, role, onMessage, onState) {
	const base = signalUrl.replace(/\/$/, "");
	let id = null;
	const events = new EventSource(`${base}/signal/events?room=${encodeURIComponent(room)}&role=${role}`);
	events.onerror = () => onState("signaling error (retrying)");
	events.onmessage = (e) => {
		const m = JSON.parse(e.data);
		if (m.type === "hello") id = m.id;
		else if (m.type === "replaced") { events.close(); onState("replaced by another renderer page"); }
		else onMessage(m);
	};
	const send = (message) => fetch(`${base}/signal/send?room=${encodeURIComponent(room)}&role=${role}&id=${id}`, {
		method: "POST",
		body: JSON.stringify(message),
	});
	return { send, close: () => events.close() };
}

function setupChannel(channel, onOpen, onClose) {
	channel.binaryType = "arraybuffer";
	channel.onopen = () => onOpen(channel);
	channel.onclose = onClose;
}

/**
 * Client side: one peer connection to the room's renderer, re-created whenever the renderer (re)appears.
 * @param {{signalUrl: string, room: string, iceServers?: RTCIceServer[], onChannel: (c: RTCDataChannel) => void, onState?: (s: string) => void}} o
 */
export function connectClient({ signalUrl, room, iceServers = [], onChannel, onState = () => {} }) {
	let pc = null;
	const signaling = openSignaling(signalUrl, room, "client", async (m) => {
		if (m.type === "peer") {
			pc?.close();
			const conn = (pc = new RTCPeerConnection({ iceServers }));
			setupChannel(conn.createDataChannel("frames", { ordered: true }), (c) => { onState("open"); onChannel(c); }, () => {
				if (pc === conn) onState("closed");
			});
			await conn.setLocalDescription(await conn.createOffer());
			await gathered(conn);
			await signaling.send({ type: "offer", sdp: conn.localDescription.sdp });
			onState("connecting");
		} else if (m.type === "answer") {
			await pc?.setRemoteDescription({ type: "answer", sdp: m.sdp });
		} else if (m.type === "peer-left") {
			pc?.close();
			pc = null;
			onState("renderer left (waiting)");
		}
	}, onState);
	onState("waiting for renderer");
	return {
		close() { signaling.close(); pc?.close(); pc = null; onState("disconnected"); },
	};
}

/**
 * Renderer side: one peer connection per client.
 * @param {{signalUrl: string, room: string, iceServers?: RTCIceServer[],
 *          onChannel: (c: RTCDataChannel, clientId: string) => void, onClientClosed: (clientId: string) => void,
 *          onState?: (s: string) => void}} o
 */
export function connectRenderer({ signalUrl, room, iceServers = [], onChannel, onClientClosed, onState = () => {} }) {
	const peers = new Map(); // client id -> RTCPeerConnection
	const drop = (id) => {
		peers.get(id)?.close();
		if (peers.delete(id)) onClientClosed(id);
	};
	const signaling = openSignaling(signalUrl, room, "renderer", async (m) => {
		if (m.type === "offer") {
			drop(m.from);
			const id = m.from;
			const conn = new RTCPeerConnection({ iceServers });
			peers.set(id, conn);
			conn.ondatachannel = (e) => setupChannel(e.channel, (c) => onChannel(c, id), () => { if (peers.get(id) === conn) drop(id); });
			await conn.setRemoteDescription({ type: "offer", sdp: m.sdp });
			await conn.setLocalDescription(await conn.createAnswer());
			await gathered(conn);
			await signaling.send({ type: "answer", sdp: conn.localDescription.sdp, to: id });
		} else if (m.type === "peer-left") {
			drop(m.id);
		}
	}, onState);
	onState("waiting for clients");
	return {
		close() {
			signaling.close();
			for (const id of [...peers.keys()]) drop(id);
		},
	};
}
