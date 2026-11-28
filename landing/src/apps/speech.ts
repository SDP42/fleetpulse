// Browser speech (no keys, no servers): Web Speech API recognition + speechSynthesis. Chrome/Edge/Safari support varies.
export const canListen = () => typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)

export function listen(lang = 'en-IN', onPartial?: (t: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) return reject(new Error('Speech recognition is not supported in this browser — type instead.'))
    const r = new SR()
    r.lang = lang
    r.interimResults = true
    r.maxAlternatives = 1
    let final = ''
    r.onresult = (e: any) => {
      let text = ''
      for (const res of e.results) text += res[0].transcript
      final = text
      onPartial?.(text)
    }
    r.onerror = (e: any) => reject(new Error(e.error === 'not-allowed' ? 'Microphone permission denied.' : `Speech error: ${e.error}`))
    r.onend = () => resolve(final.trim())
    r.start()
  })
}

export function say(text: string, lang = 'en-IN') {
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text.replace(/[*#>`]/g, ''))
  u.lang = lang
  u.rate = 1.02
  window.speechSynthesis.speak(u)
}
