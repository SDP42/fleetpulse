import { AnimatePresence, motion } from 'framer-motion'

/** Full-screen zoom-through transition from the landing page into the control room. */
export function Portal({ open }: { open: boolean }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="portal" initial={{ clipPath: 'circle(0% at 50% 50%)' }} animate={{ clipPath: 'circle(150% at 50% 50%)' }} transition={{ duration: 1.1, ease: [0.76, 0, 0.24, 1] }}>
          <motion.div className="portal-grid" initial={{ scale: 3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 1.3, ease: 'easeOut' }} />
          <motion.div className="portal-text mono" initial={{ opacity: 0, letterSpacing: '1em' }} animate={{ opacity: 1, letterSpacing: '0.3em' }} transition={{ delay: 0.5, duration: 0.8 }}>
            ENTERING CONTROL ROOM
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
