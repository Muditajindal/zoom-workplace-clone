"""Quick standalone WebSocket signaling smoke test for ConnectMeet."""

import asyncio
import json

import websockets


async def test_signaling():
    meeting_id = "TEST1234567"
    uri_1 = f"ws://127.0.0.1:8000/ws/{meeting_id}?display_name=Host&role=host"
    uri_2 = f"ws://127.0.0.1:8000/ws/{meeting_id}?display_name=Guest&role=participant"

    async with websockets.connect(uri_1) as participant1:
        first_message = json.loads(await participant1.recv())
        print("Participant 1 received:", first_message)

        async with websockets.connect(uri_2) as participant2:
            second_message = json.loads(await participant2.recv())
            print("Participant 2 received:", second_message)

            notification = json.loads(await participant1.recv())
            print("Participant 1 received:", notification)

            offer_payload = {
                "type": "offer",
                "target_id": second_message["peer_id"],
                "sdp": {"type": "offer", "sdp": "v=0"},
            }
            await participant1.send(json.dumps(offer_payload))

            relayed_offer = json.loads(await participant2.recv())
            print("Participant 2 received relayed offer:", relayed_offer["type"])


if __name__ == "__main__":
    asyncio.run(test_signaling())
