# Voice-over for the pricing video: edge-tts Indian English voice, word timings kept for sync.
import asyncio, json, subprocess, sys, edge_tts
VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-IN-NeerjaExpressiveNeural"
ONLY = sys.argv[2].split(",") if len(sys.argv) > 2 else None  # re-record just these lines, keep the rest
LINES = [
 ("hook",   "Registers. Excel sheets. Five different apps. And still... nobody sees the whole school.", "+11%", "-1Hz"),
 ("turn",   "What if one system ran all of it, and you paid only for the students you actually have?", "+12%", "+0Hz"),
 ("free",   "No fee per teacher. No fee per login. Every teacher, every parent, joins free.", "+12%", "+1Hz"),
 ("build",  "Think of SchoolOS like a building. You add floors as your school grows.", "+10%", "+0Hz"),
 ("ess",    "The ground floor is Essentials. Twenty rupees per student, a month. Students, attendance, fees, exams, report cards, and a parent app.", "+11%", "+0Hz"),
 ("smart",  "Add a floor for thirty-five rupees, and you get Smart School. Front office, admissions, accounts and payroll, academic planning, and WhatsApp alerts to parents.", "+12%", "+0Hz"),
 ("tease",  "And then... there's the top floor.", "-6%", "-2Hz"),
 ("prem",   "Premium. Forty-five rupees. An AI assistant you can simply talk to, in Hindi or English. Daily alerts on unpaid fees and absent students. And marks, straight from a photo.", "+11%", "+1Hz"),
 ("web",    "On top of that, we build your school's website, and keep it updated, every month. Hosting, domain, design. All included.", "+11%", "+1Hz"),
 ("custom", "And SchoolOS adapts to you. Your report card format. Your own forms. Even an app with your school's name on it.", "+11%", "+1Hz"),
 ("value",  "Pay yearly, and you pay for ten months, but use all twelve. That's Premium at about one rupee twenty-three paise, per child, per day.", "+10%", "+0Hz"),
 ("outro",  "Your data stays yours. Upgrade any time. Start with a free ten-day pilot. SchoolOS AI.", "+7%", "+0Hz"),
]
async def main():
    out = json.load(open("vo.json", encoding="utf-8")) if ONLY else {}
    for sid, text, rate, pitch in LINES:
        if ONLY and sid not in ONLY: continue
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
        print(sid, round(d, 2), len(words))
    json.dump(out, open("vo.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
asyncio.run(main())
