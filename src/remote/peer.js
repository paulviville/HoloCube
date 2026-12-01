/**
 * WebRTC peer setup through the RemoteRenderer signaling server (SSE + POST, see RemoteRenderer/server.mjs).
 * The client creates the DataChannel and the offer; the renderer answers. ICE is not trickled:
 * each side waits for candidate gathering to finish and sends one complete SDP.
 *
 * @param {object} o
 * @param {string} o.signalUrl      e.g. "http://localhost:8090"
 * @param {string} o.room
 * @param {"client"|"renderer"} o.role
 * @param {RTCIceServer[]} [o.iceServers]  empty = host candidates only (same machine / LAN)
 * @param {(channel: RTCDataChannel) => void} o.onChannel  called when the DataChannel opens
 * @param {(state: string) => void} [o.onState]
 * @returns {{ close: () => void }}
 */
export function connectPeer({ signalUrl, room, role, iceServers = [], onChannel, onState = () => {} }) {
	const base = signalUrl.replace(/\/$/, "");
	const query = `room=${encodeURIComponent(room)}&role=${role}`;
	const send = (message) => fetch(`${base}/signal/send?${query}`, { method: "POST", body: JSON.stringify(message) });
	let pc = null;

	const reset = () => {
		pc?.close();
		pc = new RTCPeerConnection({ iceServers });
		pc.onconnectionstatechange = () => onState(pc.connectionState);
		pc.ondatachannel = (e) => setupChannel(e.channel);
		return pc;
	};

	const setupChannel = (channel) => {
		channel.binaryType = "arraybuffer";
		channel.onopen = () => { onState("open"); onChannel(channel); };
		channel.onclose = () => onState("closed");
	};

	const gathered = (conn) => new Promise((resolve) => {
		if (conn.iceGatheringState === "complete") return resolve();
		const done = () => { if (conn.iceGatheringState === "complete") resolve(); };
		conn.addEventListener("icegatheringstatechange", done);
		setTimeout(resolve, 3000); // don't wait forever on unreachable STUN servers
	});

	const offer = async () => {
		const conn = reset();
		setupChannel(conn.createDataChannel("frames", { ordered: true }));
		await conn.setLocalDescription(await conn.createOffer());
		await gathered(conn);
		await send({ type: "offer", sdp: conn.localDescription.sdp });
		onState("offer sent");
	};

	const events = new EventSource(`${base}/signal/events?${query}`);
	events.onopen = () => onState("waiting for peer");
	events.onerror = () => onState("signaling error");
	events.onmessage = async (e) => {
		const m = JSON.parse(e.data);
		if (m.type === "peer" && role === "client") await offer();
		else if (m.type === "peer-left") onState("peer left");
		else if (m.type === "offer" && role === "renderer") {
			const conn = reset();
			await conn.setRemoteDescription({ type: "offer", sdp: m.sdp });
			await conn.setLocalDescription(await conn.createAnswer());
			await gathered(conn);
			await send({ type: "answer", sdp: conn.localDescription.sdp });
			onState("answer sent");
		} else if (m.type === "answer" && role === "client") {
			await pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
		}
	};

	return {
		close() {
			events.close();
			pc?.close();
			pc = null;
			onState("closed");
		},
	};
}
