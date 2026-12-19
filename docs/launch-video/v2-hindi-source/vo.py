import asyncio, json, subprocess, sys, edge_tts
VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-IN-NeerjaExpressiveNeural"
# (scene id, text, rate, pitch)
LINES = [
 ("chaos",    "हर सुबह, वही कहानी। रजिस्टर, फ़ीस की डायरी, बारह व्हाट्सऐप ग्रुप। संभालने के लिए, इतनी सारी चीज़ें।", "-4%", "-2Hz"),
 ("converge", "लेकिन सोचिए... अगर ये सब, एक साथ आ जाए?", "-10%", "+0Hz"),
 ("reveal",   "पेश है... स्कूल ओ एस, ए आई।", "-10%", "+2Hz"),
 ("tagline",  "पूरा स्कूल चलाने के लिए, एक ही सिस्टम। हर दिन।", "-4%", "+0Hz"),
 ("dash",     "लॉग इन करते ही, पूरा स्कूल आपके सामने। हाज़िरी, छुट्टियाँ, एडमिशन, अलर्ट।", "+0%", "+0Hz"),
 ("attend",   "टीचर्स सेकंडों में हाज़िरी लगाते हैं, और आपको तुरंत दिखती है।", "+0%", "+1Hz"),
 ("paper",    "जिस क्वेश्चन पेपर में पूरी शाम निकल जाती थी? अब मिनटों में तैयार।", "+0%", "+1Hz"),
 ("plan",     "टाइमटेबल और सिलेबस, सब ट्रैक पर। और कोई क्लास पीछे हो, तो पहले ही पता चल जाता है।", "+4%", "+0Hz"),
 ("admit",    "हर एडमिशन इन्क्वायरी का फ़ॉलो-अप। कुछ भी नहीं छूटता।", "+0%", "+0Hz"),
 ("ai",       "और कोई सवाल हो? बस पूछिए। हिंदी में, या इंग्लिश में।", "-2%", "+2Hz"),
 ("roles",    "प्रिंसिपल, टीचर्स, पेरेंट्स, अकाउंट्स, रिसेप्शन। सब, एक ही सिस्टम पर।", "-2%", "+0Hz"),
 ("outro",    "स्कूल ओ एस, ए आई। भागदौड़ कम, पढ़ाई ज़्यादा। आज ही अपना डेमो बुक करें।", "-6%", "+0Hz"),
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
