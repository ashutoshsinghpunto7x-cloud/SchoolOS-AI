import asyncio, json, subprocess, sys, edge_tts
VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-IN-NeerjaExpressiveNeural"
LINES = [
 ("hook",   "You built a school. But do you really know what's happening in it... today?", "+6%", "-1Hz"),
 ("blind",  "Pending fees. Forgotten enquiries. Late staff. And you hear about it last.", "+8%", "-1Hz"),
 ("reveal", "SchoolOS AI puts your whole school in your pocket.", "+2%", "+1Hz"),
 ("fees",   "See every rupee collected, and every rupee pending.", "+6%", "+1Hz"),
 ("admit",  "Every enquiry followed up, so no admission slips away.", "+6%", "+1Hz"),
 ("staff",  "Staff attendance, salaries and expenses, in one place.", "+6%", "+1Hz"),
 ("ask",    "Just ask: how much did we collect this week?", "+4%", "+1Hz"),
 ("outro",  "SchoolOS AI. Run your school, from anywhere.", "-4%", "+0Hz"),
]
async def main():
    out = {}
    for sid, text, rate, pitch in LINES:
        mp3 = f"vo_{sid}.mp3"; words = []
        with open(mp3, "wb") as fh:
            async for ch in edge_tts.Communicate(text, VOICE, rate=rate, pitch=pitch, boundary="WordBoundary").stream():
                if ch["type"] == "audio": fh.write(ch["data"])
                elif ch["type"] == "WordBoundary": words.append([round(ch["offset"]/1e7, 3), ch["text"]])
        wav = mp3[:-4] + ".wav"
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",mp3,"-af","silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse","-ar","44100",wav], check=True)
        d = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",wav]).decode())
        w0 = words[0][0] if words else 0
        out[sid] = {"file": wav, "dur": round(d, 3), "text": text, "words": [[round(o - w0, 3), w] for o, w in words]}
        print(sid, round(d, 2))
    json.dump(out, open("vo.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
asyncio.run(main())
