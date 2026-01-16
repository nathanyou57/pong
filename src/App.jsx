import { useEffect, useRef, useState } from 'react'
import './App.css'
import { auth, db, provider } from './firebase'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore'

const CANVAS_WIDTH = 760
const CANVAS_HEIGHT = 480
const PADDLE_Y = CANVAS_HEIGHT - 38

const newPaddle = () => ({
  width: 140,
  height: 12,
  x: (CANVAS_WIDTH - 140) / 2,
  speed: 540,
})

const newBall = () => {
  const vx = Math.random() > 0.5 ? 230 : -230
  return { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2, r: 9, vx, vy: 260 }
}

function App() {
  const canvasRef = useRef(null)
  const animationRef = useRef(null)
  const lastTimeRef = useRef(0)
  const runningRef = useRef(false)
  const paddleRef = useRef(newPaddle())
  const ballRef = useRef(newBall())
  const keysRef = useRef({ left: false, right: false })

  const [isRunning, setIsRunning] = useState(false)
  const [score, setScore] = useState(0)
  const [bestLocal, setBestLocal] = useState(() => {
    const stored = localStorage.getItem('bestScore')
    return stored ? Number(stored) : 0
  })
  const [user, setUser] = useState(null)
  const [leaderboard, setLeaderboard] = useState([])
  const [status, setStatus] = useState(
    'Move with ← → or A/D. Press Space to start or pause.'
  )
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const scoresRef = collection(db, 'scores')

  const draw = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

    // background
    const gradient = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
    gradient.addColorStop(0, '#0d1b2a')
    gradient.addColorStop(1, '#0b1220')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

    ctx.strokeStyle = 'rgba(255,255,255,0.07)'
    ctx.lineWidth = 2
    ctx.setLineDash([8, 10])
    ctx.beginPath()
    ctx.moveTo(CANVAS_WIDTH / 2, 0)
    ctx.lineTo(CANVAS_WIDTH / 2, CANVAS_HEIGHT)
    ctx.stroke()
    ctx.setLineDash([])

    // paddle
    const paddle = paddleRef.current
    ctx.fillStyle = '#4ade80'
    ctx.shadowColor = '#4ade80'
    ctx.shadowBlur = 12
    ctx.fillRect(paddle.x, PADDLE_Y, paddle.width, paddle.height)
    ctx.shadowBlur = 0

    // ball
    const ball = ballRef.current
    ctx.fillStyle = '#60a5fa'
    ctx.beginPath()
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2)
    ctx.fill()

    // score heads-up display
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.font = '16px "Inter", system-ui, -apple-system, sans-serif'
    ctx.fillText(`Score: ${score}`, 16, 24)
    ctx.fillText(`Best (local): ${bestLocal}`, 16, 46)
    ctx.fillText(isRunning ? 'Playing' : 'Paused', CANVAS_WIDTH - 104, 24)
  }

  const clampPaddle = () => {
    const paddle = paddleRef.current
    paddle.x = Math.min(
      Math.max(paddle.x, 8),
      CANVAS_WIDTH - paddle.width - 8
    )
  }

  const resetPositions = (resetScore = false) => {
    paddleRef.current = newPaddle()
    ballRef.current = newBall()
    if (resetScore) setScore(0)
    setSaveMessage('')
    setStatus('Move with ← → or A/D. Press Space to start or pause.')
    draw()
  }

  const updateScore = () => {
    setScore((prev) => {
      const next = prev + 1
      if (next > bestLocal) {
        setBestLocal(next)
        localStorage.setItem('bestScore', String(next))
      }
      return next
    })
  }

  const handleBallPhysics = (dt) => {
    const paddle = paddleRef.current
    const ball = ballRef.current
    const keys = keysRef.current

    const dir = (keys.left ? -1 : 0) + (keys.right ? 1 : 0)
    paddle.x += dir * paddle.speed * dt
    clampPaddle()

    ball.x += ball.vx * dt
    ball.y += ball.vy * dt

    // walls
    if (ball.x - ball.r <= 0) {
      ball.x = ball.r
      ball.vx *= -1
    } else if (ball.x + ball.r >= CANVAS_WIDTH) {
      ball.x = CANVAS_WIDTH - ball.r
      ball.vx *= -1
    }
    if (ball.y - ball.r <= 0) {
      ball.y = ball.r
      ball.vy = Math.abs(ball.vy)
    }

    // paddle collision
    const withinPaddleY =
      ball.y + ball.r >= PADDLE_Y && ball.y + ball.r <= PADDLE_Y + paddle.height
    const withinPaddleX =
      ball.x >= paddle.x && ball.x <= paddle.x + paddle.width

    if (withinPaddleY && withinPaddleX && ball.vy > 0) {
      const offset =
        (ball.x - (paddle.x + paddle.width / 2)) / (paddle.width / 2)
      const speed = Math.min(
        Math.hypot(ball.vx, ball.vy) * 1.03,
        800
      )
      const angle = offset * (Math.PI / 3) // up to ~60 degrees
      ball.vx = speed * Math.sin(angle)
      ball.vy = -Math.abs(speed * Math.cos(angle))
      ball.y = PADDLE_Y - ball.r
      updateScore()
      setStatus('Nice hit!')
    }

    if (ball.y - ball.r > CANVAS_HEIGHT) {
      runningRef.current = false
      setIsRunning(false)
      setStatus('You missed! Press Space or Play to try again.')
    }
  }

  const loop = (timestamp) => {
    if (!runningRef.current) return
    if (!lastTimeRef.current) lastTimeRef.current = timestamp
    const dt = Math.min((timestamp - lastTimeRef.current) / 1000, 0.03)
    lastTimeRef.current = timestamp

    handleBallPhysics(dt)
    draw()
    animationRef.current = requestAnimationFrame(loop)
  }

  const startLoop = () => {
    runningRef.current = true
    lastTimeRef.current = 0
    animationRef.current = requestAnimationFrame(loop)
  }

  const stopLoop = () => {
    runningRef.current = false
    if (animationRef.current) cancelAnimationFrame(animationRef.current)
  }

  const togglePlay = () => {
    if (!runningRef.current) {
      if (ballRef.current.y - ballRef.current.r > CANVAS_HEIGHT) {
        resetPositions()
      }
      setStatus('Keep the ball in play!')
      setIsRunning(true)
    } else {
      setStatus('Paused. Press Space or Play to continue.')
      setIsRunning(false)
    }
  }

  const handleSaveScore = async () => {
    if (!user) {
      setSaveMessage('Sign in to save scores.')
      return
    }
    if (score <= 0) {
      setSaveMessage('Play a round to earn a score first.')
      return
    }

    setSaving(true)
    setSaveMessage('')
    try {
      await addDoc(scoresRef, {
        score,
        userId: user.uid,
        player: user.displayName || user.email || 'Anonymous',
        createdAt: serverTimestamp(),
      })
      setSaveMessage('Saved to the cloud!')
    } catch (err) {
      setSaveMessage('Could not save score. Please try again.')
      console.error('Error saving score', err)
    } finally {
      setSaving(false)
    }
  }

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, provider)
      setSaveMessage('Signed in — play to set a score!')
      setAuthMessage('Signed in with Google.')
    } catch (err) {
      console.error('Sign-in failed', err)
      setAuthMessage('Google sign-in failed. Check console for details.')
    }
  }

  const handleEmailSignUp = async () => {
    if (!email || !password) {
      setAuthMessage('Email and password are required.')
      return
    }
    try {
      await createUserWithEmailAndPassword(auth, email, password)
      setAuthMessage('Account created — you are now signed in.')
      setSaveMessage('')
    } catch (err) {
      console.error('Email sign-up failed', err)
      setAuthMessage(err.message || 'Sign-up failed.')
    }
  }

  const handleEmailSignIn = async () => {
    if (!email || !password) {
      setAuthMessage('Email and password are required.')
      return
    }
    try {
      await signInWithEmailAndPassword(auth, email, password)
      setAuthMessage('Signed in with email/password.')
      setSaveMessage('')
    } catch (err) {
      console.error('Email sign-in failed', err)
      setAuthMessage(err.message || 'Sign-in failed.')
    }
  }

  const handleSignOut = async () => {
    await signOut(auth)
    setSaveMessage('Signed out. Playing as guest.')
    setAuthMessage('')
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas) {
      canvas.width = CANVAS_WIDTH
      canvas.height = CANVAS_HEIGHT
      draw()
    }
  }, [])

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => setUser(nextUser))
    return () => unsub()
  }, [])

  useEffect(() => {
    const q = query(scoresRef, orderBy('score', 'desc'), orderBy('createdAt', 'desc'), limit(10))
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
        setLeaderboard(rows)
      },
      (err) => console.error('Leaderboard error', err)
    )
    return () => unsub()
  }, [])

  useEffect(() => {
    runningRef.current = isRunning
    if (isRunning) {
      startLoop()
    } else {
      stopLoop()
      draw()
    }
    return () => stopLoop()
  }, [isRunning])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = true
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = true
      if (e.code === 'Space') {
        e.preventDefault()
        togglePlay()
      }
    }
    const handleKeyUp = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = false
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = false
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [])

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <div className="brand__title">Firebase Pong</div>
          <div className="brand__subtitle">Play, sign in, and save your score</div>
        </div>
        <div className="auth">
          {user ? (
            <div className="auth__user">
              <div className="avatar">
                {(user.displayName || user.email || 'P')[0]?.toUpperCase()}
              </div>
              <div className="auth__meta">
                <span className="auth__name">{user.displayName || user.email}</span>
                <span className="auth__note">Signed in</span>
              </div>
              <button className="ghost" onClick={handleSignOut}>
                Sign out
              </button>
            </div>
          ) : (
            <button className="primary" onClick={handleSignIn}>
              Sign in with Google
            </button>
          )}
        </div>
      </header>

      <main className="layout">
        <section className="card game">
          <div className="status-bar">
            <div className="pill">Score: {score}</div>
            <div className="pill">Best (local): {bestLocal}</div>
            <div className="pill">{user ? 'Cloud saves ON' : 'Playing as guest'}</div>
          </div>

          <div className="canvas-shell">
            <canvas ref={canvasRef} />
          </div>

          <div className="controls">
            <button className="primary" onClick={togglePlay}>
              {isRunning ? 'Pause' : 'Play'}
            </button>
            <button className="ghost" onClick={() => resetPositions(true)}>
              New game
            </button>
            <button
              className="secondary"
              onClick={handleSaveScore}
              disabled={!user || score <= 0 || saving}
              title={!user ? 'Sign in to save to Firestore' : undefined}
            >
              {saving ? 'Saving…' : 'Save score to cloud'}
            </button>
          </div>

          <p className="status">{status}</p>
          {saveMessage && <p className="status status--muted">{saveMessage}</p>}
          <p className="hint">Controls: ← → or A/D to move. Space toggles play/pause.</p>
        </section>

        <section className="card leaderboard">
          <div className="leaderboard__header">
            <h2>Leaderboard</h2>
            <p>Top 10 scores saved to Firestore (live)</p>
          </div>
          <ol className="leaderboard__list">
            {leaderboard.length === 0 && (
              <li className="leaderboard__empty">No scores yet — be the first!</li>
            )}
            {leaderboard.map((row, idx) => (
              <li key={row.id} className="leaderboard__row">
                <span className="rank">#{idx + 1}</span>
                <div className="player">
                  <div className="avatar small">
                    {(row.player || 'P')[0]?.toUpperCase()}
                  </div>
                  <div className="player__meta">
                    <span className="player__name">{row.player || 'Anonymous'}</span>
                    <span className="player__sub">{row.userId ? 'Firebase auth' : 'Guest'}</span>
                  </div>
                </div>
                <span className="score">{row.score}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="card auth-card">
          <div className="leaderboard__header">
            <h2>Email / Password Auth</h2>
            <p>Create an account or sign in, then compare the guest vs member view.</p>
          </div>
          <div className="auth-form">
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="auth-form__buttons">
              <button className="primary" onClick={handleEmailSignUp}>
                Sign up (email)
              </button>
              <button className="secondary" onClick={handleEmailSignIn}>
                Sign in (email)
              </button>
              <button className="ghost" onClick={handleSignIn}>
                Sign in with Google
              </button>
            </div>
            {authMessage && <p className="status status--muted">{authMessage}</p>}
          </div>
        </section>

        <section className="card gated">
          <div className="leaderboard__header">
            <h2>Logged-in vs Logged-out Views</h2>
            <p>Shows different content depending on authentication state.</p>
          </div>
          {user ? (
            <div className="gated__content">
              <div className="pill">Member view</div>
              <p>
                Thanks for signing in, {user.displayName || user.email || 'player'}! Your scores
                can be saved to the cloud, and you can see member-only notes here.
              </p>
              <ul className="gated__list">
                <li>Cloud save enabled for your UID</li>
                <li>Leaderboard writes allowed by Firestore rules (auth required)</li>
                <li>Play to set a new high score and save it</li>
              </ul>
            </div>
          ) : (
            <div className="gated__locked">
              <div className="pill">Guest view</div>
              <p>You are playing as a guest. Sign in to unlock cloud saves and member notes.</p>
              <p className="hint">Guest players can still practice and keep local best scores.</p>
            </div>
          )}
        </section>

        <section className="card public">
          <div className="leaderboard__header">
            <h2>Public Content</h2>
            <p>Accessible to everyone, even when not signed in.</p>
          </div>
          <p className="status--muted">
            This section represents data anyone can read. Use Firestore rules to allow public reads
            while keeping writes locked down, or keep both gated for authenticated users.
          </p>
        </section>
      </main>
      </div>
  )
}

export default App
