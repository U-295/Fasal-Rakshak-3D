export type AppLanguage = "EN" | "KN" | "HI";

export interface UIStrings {
  tabs: {
    studio: string;
    rag: string;
    kvk: string;
    history: string;
  };
  scanLeaf: string;
  cameraPresets: {
    reset: string;
    top: string;
    macro: string;
  };
  hud: {
    timelineLabel: string;
    dayPrefix: string;
    untreated: string;
    treated: string;
    xrayView: string;
  };
  diagnostics: {
    healthScore: string;
    confidence: string;
    uploadTrigger: string;
    whereTitle: string;
    whyTitle: string;
    cureTitle: string;
  };
}

export const UI_COPY: Record<AppLanguage, UIStrings> = {
  EN: {
    tabs: {
      studio: "3D Twin Studio",
      rag: "ICAR RAG Assistant",
      kvk: "KVK War Room",
      history: "Scan History",
    },
    scanLeaf: "Scan Leaf",
    cameraPresets: {
      reset: "Reset View",
      top: "Top-Down",
      macro: "Macro Detail",
    },
    hud: {
      timelineLabel: "Progression Twin",
      dayPrefix: "Day",
      untreated: "Untreated",
      treated: "Treated",
      xrayView: "X-Ray Vascular View",
    },
    diagnostics: {
      healthScore: "Specimen Health Score",
      confidence: "Pathogen Confidence",
      uploadTrigger: "Upload / Live Camera",
      whereTitle: "01. Where & What (Pathogen Identification)",
      whyTitle: "02. Why It Happened (Environmental Trigger)",
      cureTitle: "03. How to Cure & Prune (ICAR Verified Protocol)",
    },
  },
  KN: {
    tabs: {
      studio: "3D ಟ್ವಿನ್ ಸ್ಟುಡಿಯೋ",
      rag: "ICAR RAG ಸಹಾಯಕ",
      kvk: "KVK ವಾರ್ ರೂಮ್",
      history: "ಸ್ಕ್ಯಾನ್ ಇತಿಹಾಸ",
    },
    scanLeaf: "ಎಲೆ ಸ್ಕ್ಯಾನ್",
    cameraPresets: {
      reset: "ಮೂಲ ನೋಟ",
      top: "ಮೇಲಿನಿಂದ",
      macro: "ಸೂಕ್ಷ್ಮ ನೋಟ",
    },
    hud: {
      timelineLabel: "ರೋಗ ಪ್ರಗತಿ",
      dayPrefix: "ದಿನ",
      untreated: "ಚಿಕಿತ್ಸೆ ರಹಿತ",
      treated: "ಚಿಕಿತ್ಸೆ ಸಹಿತ",
      xrayView: "ಎಕ್ಸ್-ರೇ ನಾಳ ನೋಟ",
    },
    diagnostics: {
      healthScore: "ಮಾದರಿ ಆರೋಗ್ಯ ಅಂಕ",
      confidence: "ರೋಗಾಣು ಖಚಿತತೆ",
      uploadTrigger: "ಅಪ್‌ಲೋಡ್ / ಲೈವ್ ಕ್ಯಾಮೆರಾ",
      whereTitle: "01. ಎಲ್ಲಿ ಮತ್ತು ಏನು (ರೋಗಾಣು ಗುರುತಿಸುವಿಕೆ)",
      whyTitle: "02. ಏಕೆ ಸಂಭವಿಸಿತು (ಪರಿಸರ ಕಾರಣ)",
      cureTitle: "03. ಚಿಕಿತ್ಸೆ ಮತ್ತು ಕತ್ತರಿಸುವಿಕೆ (ICAR ವಿಧಾನ)",
    },
  },
  HI: {
    tabs: {
      studio: "3D ट्विन स्टूडियो",
      rag: "ICAR RAG सहायक",
      kvk: "KVK वॉर रूम",
      history: "स्कैन इतिहास",
    },
    scanLeaf: "पत्ती स्कैन",
    cameraPresets: {
      reset: "रीसेट व्यू",
      top: "टॉप-डाउन",
      macro: "मैक्रो विवरण",
    },
    hud: {
      timelineLabel: "प्रगति सिमुलेशन",
      dayPrefix: "दिन",
      untreated: "अनुपचारित",
      treated: "उपचारित",
      xrayView: "एक्स-रे वैस्कुलर व्यू",
    },
    diagnostics: {
      healthScore: "नमूना स्वास्थ्य स्कोर",
      confidence: "रोगज़नक़ विश्वास",
      uploadTrigger: "अपलोड / लाइव कैमरा",
      whereTitle: "01. कहाँ और क्या (रोगज़नक़ पहचान)",
      whyTitle: "02. यह क्यों हुआ (पर्यावरणीय कारण)",
      cureTitle: "03. उपचार और छंटाई (ICAR सत्यापित प्रोटोकॉल)",
    },
  },
};
