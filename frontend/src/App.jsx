import { useEffect, useState, useRef } from "react";
import { gapi } from "gapi-script";

// Utility function to assign color based on status text
const getStatusColor = (status) => {
  if (!status) return "gray";
  if (status.toLowerCase().includes("ready") || status.toLowerCase().includes("ok")) return "green";
  if (status.toLowerCase().includes("timeout") || status.toLowerCase().includes("no models")) return "orange";
  if (status.toLowerCase().includes("offline") || status.toLowerCase().includes("error")) return "red";
  return "gray";
};

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

const App = () => {
  const [messages, setMessages] = useState([]);
  const [listening, setListening] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState("");
  const [gmailData, setGmailData] = useState([]);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [currentModel, setCurrentModel] = useState(navigator.onLine ? "OpenRouter (Mistral)" : "Ollama (LLaMA2)");
  const [hasActivated, setHasActivated] = useState(false);
  const [offlineInput, setOfflineInput] = useState("");


  const synth = window.speechSynthesis;
  const wakePhrase = "hello jarvis";
  const recognition = useRef(null);

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech Recognition API not supported in this browser.");
      return;
    }

    recognition.current = new SpeechRecognition();
    recognition.current.continuous = false;
    recognition.current.interimResults = false;
    recognition.current.lang = "en-US";

    recognition.current.onresult = (e) => {
    const speechToText = e.results[0][0].transcript.trim();
    console.log("Speech recognized:", speechToText);
    handleVoiceCommand(speechToText);
    setListening(false);
    };


    recognition.current.onerror = (e) => {
      console.error("Speech recognition error:", e.error);
      if (e.error === "no-speech" || e.error === "aborted") {
        speak("I didn't catch that. Please try again.");
      } else if (e.error === "not-allowed") {
        speak("Permission to use microphone denied.");
      } else {
        speak("Speech recognition error occurred.");
      }
      setListening(false);
    };

    recognition.current.onend = () => {
      setListening(false);
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
  setCurrentModel(isOnline ? "OpenRouter (Mistral)" : "Ollama (LLaMA2)");
}, [isOnline]);


  useEffect(() => {
    const testOllama = async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);

        const response = await fetch("http://localhost:11434/api/tags", {
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();

        setOllamaStatus(
          data.models.length > 0
            ? `Ollama ready (${data.models[0].name})`
            : "No models loaded"
        );
      } catch (err) {
        setOllamaStatus(
          err.message.includes("abort")
            ? "Ollama timeout - Check if app is running"
            : "Ollama offline - Try restarting Ollama"
        );
      }
    };

    testOllama();
  }, []);

  useEffect(() => {
    const initClient = () => {
      gapi.client
        .init({
          clientId: CLIENT_ID,
          discoveryDocs: ["https://www.googleapis.com/discovery/v1/apis/gmail/v1/rest"],
          scope: "https://www.googleapis.com/auth/gmail.readonly",
        })
        .then(() => {
          console.log("GAPI client initialized");
        })
        .catch((error) => {
          console.error("Error initializing GAPI client", error);
        });
    };

    gapi.load("client:auth2", initClient);
  }, []);

  const speak = (text) => {
    if (!text) return;
    if (synth.speaking) synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    synth.speak(utter);
  };

  // Gmail handler omitted for brevity; keep as is or adapt similarly to your code

  // Weather and news functions same as your existing code

  const handleLocalCommands = (text) => {
    const lowerText = text.toLowerCase();

    if (["hi", "hello", "hey"].some((g) => lowerText.includes(g))) {
      speak("Hello! How can I assist you today?");
      return true;
    }

    if (lowerText.includes("your name") || lowerText.includes("who are you")) {
      speak("I am Jarvis, your personal AI assistant.");
      return true;
    }

    if (lowerText.includes("who made you")) {
      speak("I am created by, My sir, Rohit, who completed Btech 4th year at GIET college.");
      return true;
    }

    if (lowerText.includes("gmail")) {
      // call your gmail handler here
      speak("Fetching your Gmail inbox.");
      // fetch emails or something
      return true;
    }

    if (lowerText.includes("weather")) {
      // call weather handler
      speak("Fetching the weather for you.");
      return true;
    }

    if (lowerText.includes("news")) {
      speak("Fetching the latest news for you.");
      return true;
    }

    return false;
  };

  const handleVoiceCommand = async (text) => {
    if (!text) return;

    // Wake phrase detection for continuous listening can be implemented here
     if (text.toLowerCase().includes(wakePhrase)) {
     setHasActivated(true);
     speak("Yes sir, I am listening.");
     startListening();
     return;
    }
    // Process local commands first
    const handled = handleLocalCommands(text);
    if (handled) return;

    // Else, send to backend AI
    try {
      const mode = isOnline ? "online" : "offline";
      const res = await fetch("http://localhost:5000/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, mode }),
      });

      const data = await res.json();
      if (data.reply) {
        setMessages((prev) => [...prev, { role: "ai", content: data.reply }]);
        speak(data.reply);
      } else {
        speak("Sorry, I did not get any response.");
      }
    } catch (err) {
      console.error("Error fetching AI response:", err);
      speak("Sorry, something went wrong while fetching the response.");
    }
  };

  const startListening = () => {
    if (recognition.current && !listening) {
      try {
        recognition.current.start();
        setListening(true);
      } catch (error) {
        console.error("Failed to start recognition:", error);
      }
    }
  };

  return (
    <div>
      <h1>Jarvis AI Assistant</h1>
      {hasActivated && (
      <div style={{ margin: "1em 0" }}>
      <strong>Model:</strong> {currentModel}{" "}
    | <strong>Status:</strong>{" "}
      <span style={{ color: isOnline ? "green" : "red" }}>
       {isOnline ? "Online" : "Offline"}
      </span>{" "}
    | <strong>Ollama:</strong>{" "}
     <span style={{ color: getStatusColor(ollamaStatus) }}>
       {ollamaStatus}
     </span>
      </div>
     )}
      {isOnline ? (
  <button onClick={startListening} disabled={listening}>
    {listening ? "Listening..." : "Speak"}
  </button>
) : (
  <div>
    <input
      type="text"
      value={offlineInput}
      onChange={(e) => setOfflineInput(e.target.value)}
      placeholder="Type your question here"
      style={{ padding: "8px", width: "70%", marginRight: "10px" }}
    />
    <button
      onClick={() => {
        if (offlineInput.trim()) {
          handleVoiceCommand(offlineInput.trim());
          setOfflineInput("");
        }
      }}
    >
      Send
    </button>
  </div>
)}
      <div style={{ marginTop: "1em" }}>
        {messages.map((msg, idx) => (
      <div
  key={idx}
  style={{
    display: "flex",
    justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
    marginBottom: "0.5em"
  }}
>
  <div
    style={{
      padding: "10px 15px",
      borderRadius: "15px",
      backgroundColor: "black",
      color: "white",
      maxWidth: "70%",
      fontSize: "14px"
    }}
  >
    <strong>{msg.role === "user" ? "You:" : "Jarvis:"}</strong> {msg.content}
  </div>
</div>

        ))}
      </div>

      {/* Add your Gmail, weather, news UI and buttons here */}
    </div>
  );
};

export default App;


