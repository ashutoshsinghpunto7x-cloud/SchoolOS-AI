import asyncio, json, subprocess, sys, edge_tts
VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-IN-NeerjaExpressiveNeural"
# (scene id, text, rate, pitch)
LINES = [
 ("chaos",    "Every morning, it starts again. Registers, fee diaries, twelve WhatsApp groups. Too many things to chase.", "-6%", "-2Hz"),
 ("converge", "But what if... all of it came together?", "-12%", "+0Hz"),
 ("reveal",   "Introducing... SchoolOS AI.", "-10%", "+2Hz"),
 ("tagline",  "One system, to run your whole school. Every single day.", "-4%", "+0Hz"),
 ("dash",     "The moment you log in, your entire school is right there. Attendance, leave, admissions, alerts.", "+0%", "+0Hz"),
 ("attend",   "Teachers mark attendance in seconds, and you see it, instantly.", "+0%", "+1Hz"),
 ("paper",    "Question papers that used to steal a whole evening? Now ready in minutes.", "+0%", "+1Hz"),
 ("plan",     "Timetables and syllabus stay on track, and you know early when a class falls behind.", "+2%", "+0Hz"),
 ("admit",    "Every admission enquiry, followed up. Nothing slips through.", "+0%", "+0Hz"),
 ("ai",       "And when you have a question? Just ask. In Hindi, or in English.", "-2%", "+2Hz"),
 ("roles",    "Principal, teachers, parents, accounts, reception. Everyone, on one system.", "-2%", "+0Hz"),
 ("outro",    "SchoolOS AI. Less chasing, more teaching. Book your demo today.", "-8%", "+0Hz"),
]
async def main():
    out = {}
    for sid, text, rate, pitch in LINES:
        f = f"vo_{sid}.mp3"
        await edge_tts.Communicate(text, VOICE, rate=rate, pitch=pitch).save(f)
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f,"-af","silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse","-ar","44100",f[:-4]+".wav"],check=True); f=f[:-4]+".wav"
        d = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f]).decode().strip())
        out[sid] = {"file": f, "dur": round(d, 3), "text": text}
        print(sid, d)
    json.dump(out, open("vo.json","w"), indent=1)
asyncio.run(main())
