import React, { useState, useEffect, useRef, useCallback } from 'react';
import './App.css';
import { Task1Detail, Task2Detail, Task3Detail } from './TaskDetail';
import StateRanking from './StateRanking.js';
import indiaOutline from './assets/India_outline.svg';

const API_BASE = (process.env.REACT_APP_API_URL || 'http://127.0.0.1:8006').replace(/\/$/, '');
const API = `${API_BASE}/api`;
const AUTH_API = `${API}/auth`;
const REFRESH_MS = 15 * 60 * 1000; // 15 minutes

const STATUS = {
  safe:           { label: 'Safe',           color: '#00e5a0', glow: '0 0 20px #00e5a040' },
  semi_critical:  { label: 'Semi-Critical',  color: '#f5c842', glow: '0 0 20px #f5c84240' },
  critical:       { label: 'Critical',       color: '#ff6b4a', glow: '0 0 20px #ff6b4a40' },
  over_exploited: { label: 'Over-Exploited', color: '#ff2d55', glow: '0 0 20px #ff2d5540' },
  unknown:        { label: 'Unknown',        color: '#4a6fa5', glow: 'none' },
};

const ROLE_CONFIG = {
  farmer: {
    label: 'Farmer',
    icon: 'Agri',
    accent: '#00e5a0',
    subtitle: 'Field-ready groundwater guidance for seasonal decisions.',
    focus: 'See water stress quickly, monitor recharge trends, and prioritize nearby stations for irrigation planning.',
    highlights: ['Irrigation timing', 'Village alerts', 'Recharge health'],
    access: { ranking: false, alerts: true, task3: false, export: false },
  },
  policymaker: {
    label: 'Policy Maker',
    icon: 'Gov',
    accent: '#f5c842',
    subtitle: 'Regional oversight for allocation, intervention, and compliance.',
    focus: 'Track critical districts, compare states, and identify zones that need regulation or support programs.',
    highlights: ['District summaries', 'Critical alerts', 'Intervention planning'],
    access: { ranking: true, alerts: true, task3: true, export: true },
  },
  researcher: {
    label: 'Researcher',
    icon: 'Lab',
    accent: '#00c8ff',
    subtitle: 'Analytical access for trends, anomalies, and recharge studies.',
    focus: 'Dive into station-level patterns, export datasets, and inspect fluctuation, recharge, and depletion signals.',
    highlights: ['Trend analysis', 'CSV exports', 'Station drill-downs'],
    access: { ranking: true, alerts: true, task3: true, export: true },
  },
};

const SESSION_KEY = 'aquavue-session';
const LANGUAGE_KEY = 'aquavue-language';
const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिंदी' },
  { value: 'ta', label: 'தமிழ்' },
];

const TRANSLATIONS = {
  en: {
    language: 'Language',
    accessPortal: 'AquaVue Access Portal',
    loginHeroTitle: 'Role-based access for groundwater action across India.',
    loginHeroSubtitle: 'Sign in as a farmer, policy maker, or researcher to tailor the dashboard to the decisions you need to make.',
    secureSignIn: 'Secure Sign In',
    createAccountTitle: 'Create your AquaVue account',
    continueToAquaVue: 'Continue to AquaVue',
    login: 'Login',
    signUp: 'Sign Up',
    fullName: 'Full name',
    enterYourName: 'Enter your name',
    email: 'Email',
    password: 'Password',
    enterPassword: 'Enter password',
    confirmPassword: 'Confirm password',
    selectedRole: 'Selected role',
    pleaseWait: 'Please wait...',
    createAccount: 'Create Account',
    enterDashboard: 'Enter Dashboard',
    myWorkspace: 'My Workspace',
    districtDepth: 'District Depth',
    liveMap: 'Live Map',
    stateRanking: 'State Ranking',
    alerts: 'Alerts',
    overview: 'Overview',
    logOut: 'Log Out',
    fallbackDemoData: 'Fallback Demo Data',
    waitingForData: 'Waiting For Data',
    dbConnected: 'DB Connected',
    dbOffline: 'DB Offline',
    welcomeBack: 'Welcome back, {name}.',
    workspace: 'Workspace',
    activeAlerts: 'Active Alerts',
    stationsRequireAttention: '{count} stations require attention',
    noActiveAlerts: 'No active alerts',
    allNormal: 'All monitored stations within normal parameters',
    actionLabel: 'Action',
    realTimeGroundwaterIntelligence: 'Real-Time Groundwater Intelligence',
    aboutSubtitle: 'AquaVue monitors DWLR stations across India using groundwater intelligence for fluctuation analysis, recharge estimation, and resource evaluation.',
    assignedRole: 'Assigned Role',
    visibleStations: 'Visible Stations',
    trackedAlerts: 'Tracked Alerts',
    defaultLandingTab: 'Default Landing Tab',
    userProfile: 'User Profile',
    userSpecificDashboard: 'User-Specific Dashboard',
    yourSnapshot: 'Your AquaVue Snapshot',
    rolePriorities: 'What your role prioritizes',
    lastDataRefresh: 'Last data refresh',
    notYetRefreshed: 'Not yet refreshed',
    roleLimited: 'Role-limited',
    saveProfile: 'Save Profile',
    saving: 'Saving...',
    name: 'Name',
    avatarUrl: 'Avatar URL',
    districtAnalytics: '{region} district analytics',
    historicalGroundwaterDepthDistribution: 'Historical groundwater depth distribution',
    districtDepthSubtitle: 'This dataset tracks yearly district-level groundwater depth bands and complements the station network with a broader planning view.',
    year: 'Year',
    districtsCovered: 'Districts covered',
    stationsInYear: 'Stations in {year}',
    criticalShare: 'Critical share',
    mostStressedDistrict: 'Most stressed district',
    yearSnapshot: 'Year snapshot',
    districtFocus: 'District focus',
    selectDistrict: 'Select district',
    dominantBand: 'Dominant band',
    shallowShare: 'Shallow share',
    stressedShare: 'Stressed share',
    trendAcrossYears: 'Trend across years',
    districtRankingByStress: 'District ranking by stress',
    stations: 'Stations',
    salinity: 'Salinity',
    salinityOverview: 'Salinity Overview',
    totalMonitoredStations: 'Total monitored stations',
    interventionZones: 'Intervention zones',
    roleView: 'Role-specific view',
    purificationRecommendations: 'Purification recommendations',
    latestMeasurement: 'Latest measurement',
  },
  hi: {
    language: 'भाषा',
    accessPortal: 'एक्वाव्यू एक्सेस पोर्टल',
    loginHeroTitle: 'भारत भर में भूजल कार्यवाही के लिए भूमिका-आधारित पहुँच।',
    loginHeroSubtitle: 'डैशबोर्ड को अपनी ज़रूरत के अनुसार ढालने के लिए किसान, नीति निर्माता या शोधकर्ता के रूप में साइन इन करें।',
    secureSignIn: 'सुरक्षित साइन इन',
    createAccountTitle: 'अपना AquaVue खाता बनाएं',
    continueToAquaVue: 'AquaVue पर जारी रखें',
    login: 'लॉगिन',
    signUp: 'साइन अप',
    fullName: 'पूरा नाम',
    enterYourName: 'अपना नाम दर्ज करें',
    email: 'ईमेल',
    password: 'पासवर्ड',
    enterPassword: 'पासवर्ड दर्ज करें',
    confirmPassword: 'पासवर्ड की पुष्टि करें',
    selectedRole: 'चयनित भूमिका',
    pleaseWait: 'कृपया प्रतीक्षा करें...',
    createAccount: 'खाता बनाएं',
    enterDashboard: 'डैशबोर्ड खोलें',
    myWorkspace: 'मेरा कार्यक्षेत्र',
    districtDepth: 'जिला गहराई',
    liveMap: 'लाइव मानचित्र',
    stateRanking: 'राज्य रैंकिंग',
    alerts: 'अलर्ट',
    overview: 'सारांश',
    logOut: 'लॉग आउट',
    fallbackDemoData: 'डेमो डेटा',
    waitingForData: 'डेटा की प्रतीक्षा',
    dbConnected: 'डेटाबेस जुड़ा है',
    dbOffline: 'डेटाबेस ऑफलाइन',
    welcomeBack: 'वापसी पर स्वागत है, {name}।',
    workspace: 'कार्यक्षेत्र',
    activeAlerts: 'सक्रिय अलर्ट',
    stationsRequireAttention: '{count} स्टेशनों पर ध्यान चाहिए',
    noActiveAlerts: 'कोई सक्रिय अलर्ट नहीं',
    allNormal: 'सभी निगरानी स्टेशन सामान्य सीमा में हैं',
    actionLabel: 'कार्यवाही',
    realTimeGroundwaterIntelligence: 'रीयल-टाइम भूजल इंटेलिजेंस',
    aboutSubtitle: 'AquaVue भारत भर के DWLR स्टेशनों की निगरानी करता है और उतार-चढ़ाव, रिचार्ज तथा संसाधन मूल्यांकन की जानकारी देता है।',
    assignedRole: 'निर्धारित भूमिका',
    visibleStations: 'दिखने वाले स्टेशन',
    trackedAlerts: 'ट्रैक किए गए अलर्ट',
    defaultLandingTab: 'डिफ़ॉल्ट प्रारंभ टैब',
    userProfile: 'उपयोगकर्ता प्रोफ़ाइल',
    userSpecificDashboard: 'उपयोगकर्ता डैशबोर्ड',
    yourSnapshot: 'आपका AquaVue स्नैपशॉट',
    rolePriorities: 'आपकी भूमिका की प्राथमिकताएँ',
    lastDataRefresh: 'अंतिम डेटा रीफ्रेश',
    notYetRefreshed: 'अभी रीफ्रेश नहीं हुआ',
    roleLimited: 'भूमिका-सीमित',
    saveProfile: 'प्रोफ़ाइल सहेजें',
    saving: 'सहेजा जा रहा है...',
    name: 'नाम',
    avatarUrl: 'अवतार URL',
    districtAnalytics: '{region} जिला विश्लेषण',
    historicalGroundwaterDepthDistribution: 'ऐतिहासिक भूजल गहराई वितरण',
    districtDepthSubtitle: 'यह डेटा जिला स्तर पर वार्षिक भूजल गहराई बैंड दिखाता है और स्टेशन नेटवर्क के साथ व्यापक योजना दृश्य देता है।',
    year: 'वर्ष',
    districtsCovered: 'कवर किए गए जिले',
    stationsInYear: '{year} में स्टेशन',
    criticalShare: 'गंभीर हिस्सा',
    mostStressedDistrict: 'सबसे प्रभावित जिला',
    yearSnapshot: 'वर्ष स्नैपशॉट',
    districtFocus: 'जिला फोकस',
    selectDistrict: 'जिला चुनें',
    dominantBand: 'मुख्य बैंड',
    shallowShare: 'उथला हिस्सा',
    stressedShare: 'तनावग्रस्त हिस्सा',
    trendAcrossYears: 'वर्षों में रुझान',
    districtRankingByStress: 'तनाव के आधार पर जिला रैंकिंग',
    stations: 'स्टेशन',
    salinity: 'लवणता',
    salinityOverview: 'लवणता सारांश',
    totalMonitoredStations: 'कुल निगरानी स्टेशन',
    interventionZones: 'हस्तक्षेप क्षेत्र',
    roleView: 'भूमिका आधारित दृश्य',
    purificationRecommendations: 'शुद्धिकरण सुझाव',
    latestMeasurement: 'नवीनतम माप',
  },
  ta: {
    language: 'மொழி',
    accessPortal: 'AquaVue அணுகல் தளம்',
    loginHeroTitle: 'இந்தியா முழுவதும் நிலத்தடி நீர் நடவடிக்கைக்கு பாத்திர அடிப்படையிலான அணுகல்.',
    loginHeroSubtitle: 'உங்கள் தேவைக்கு ஏற்ப டாஷ்போர்டை பயன்படுத்த விவசாயி, கொள்கை அமைப்பாளர் அல்லது ஆய்வாளர் ஆக உள்நுழையவும்.',
    secureSignIn: 'பாதுகாப்பான உள்நுழைவு',
    createAccountTitle: 'உங்கள் AquaVue கணக்கை உருவாக்கவும்',
    continueToAquaVue: 'AquaVue-க்கு தொடரவும்',
    login: 'உள்நுழை',
    signUp: 'பதிவு செய்',
    fullName: 'முழு பெயர்',
    enterYourName: 'உங்கள் பெயரை உள்ளிடவும்',
    email: 'மின்னஞ்சல்',
    password: 'கடவுச்சொல்',
    enterPassword: 'கடவுச்சொல்லை உள்ளிடவும்',
    confirmPassword: 'கடவுச்சொல்லை உறுதிப்படுத்தவும்',
    selectedRole: 'தேர்ந்தெடுத்த பங்கு',
    pleaseWait: 'தயவு செய்து காத்திருக்கவும்...',
    createAccount: 'கணக்கு உருவாக்கு',
    enterDashboard: 'டாஷ்போர்டை திற',
    myWorkspace: 'என் பணிப்பகம்',
    districtDepth: 'மாவட்ட ஆழம்',
    liveMap: 'நேரடி வரைபடம்',
    stateRanking: 'மாநில தரவரிசை',
    alerts: 'எச்சரிக்கைகள்',
    overview: 'மேலோட்டம்',
    logOut: 'வெளியேறு',
    fallbackDemoData: 'டெமோ தரவு',
    waitingForData: 'தரவு காத்திருக்கிறது',
    dbConnected: 'தரவுத்தளம் இணைந்துள்ளது',
    dbOffline: 'தரவுத்தளம் துண்டிக்கப்பட்டது',
    welcomeBack: 'மீண்டும் வரவேற்கிறோம், {name}。',
    workspace: 'பணிப்பகம்',
    activeAlerts: 'செயலில் உள்ள எச்சரிக்கைகள்',
    stationsRequireAttention: '{count} நிலையங்களுக்கு கவனம் தேவை',
    noActiveAlerts: 'செயலில் எச்சரிக்கை இல்லை',
    allNormal: 'கண்காணிக்கப்பட்ட அனைத்து நிலையங்களும் சாதாரண நிலையில் உள்ளன',
    actionLabel: 'நடவடிக்கை',
    realTimeGroundwaterIntelligence: 'நேரடி நிலத்தடி நீர் நுண்ணறிவு',
    aboutSubtitle: 'AquaVue இந்தியா முழுவதும் உள்ள DWLR நிலையங்களை கண்காணித்து மாற்றம், ரீசார்ஜ் மற்றும் வள மதிப்பீட்டை வழங்குகிறது.',
    assignedRole: 'ஒதுக்கப்பட்ட பங்கு',
    visibleStations: 'காணப்படும் நிலையங்கள்',
    trackedAlerts: 'கண்காணிக்கப்பட்ட எச்சரிக்கைகள்',
    defaultLandingTab: 'இயல்புநிலை தொடக்க தாவல்',
    userProfile: 'பயனர் சுயவிவரம்',
    userSpecificDashboard: 'பயனர் டாஷ்போர்டு',
    yourSnapshot: 'உங்கள் AquaVue சுருக்கம்',
    rolePriorities: 'உங்கள் பங்கின் முன்னுரிமைகள்',
    lastDataRefresh: 'கடைசி தரவு புதுப்பிப்பு',
    notYetRefreshed: 'இன்னும் புதுப்பிக்கப்படவில்லை',
    roleLimited: 'பங்கு வரம்பு',
    saveProfile: 'சுயவிவரத்தை சேமி',
    saving: 'சேமிக்கப்படுகிறது...',
    name: 'பெயர்',
    avatarUrl: 'அவதார் URL',
    districtAnalytics: '{region} மாவட்ட பகுப்பாய்வு',
    historicalGroundwaterDepthDistribution: 'வரலாற்று நிலத்தடி நீர் ஆழ விநியோகம்',
    districtDepthSubtitle: 'இந்த தரவு ஆண்டு வாரியான மாவட்ட நிலத்தடி நீர் ஆழ அடுக்குகளை காட்டுகிறது மற்றும் விரிவான திட்டமிடலை வழங்குகிறது.',
    year: 'ஆண்டு',
    districtsCovered: 'உள்ளடக்கப்பட்ட மாவட்டங்கள்',
    stationsInYear: '{year} ஆம் ஆண்டின் நிலையங்கள்',
    criticalShare: 'கடுமையான பங்கு',
    mostStressedDistrict: 'அதிக பாதிப்பு மாவட்டம்',
    yearSnapshot: 'ஆண்டு சுருக்கம்',
    districtFocus: 'மாவட்ட கவனம்',
    selectDistrict: 'மாவட்டத்தை தேர்வு செய்',
    dominantBand: 'முக்கிய அடுக்கு',
    shallowShare: 'மேல் அடுக்கு பங்கு',
    stressedShare: 'அழுத்தப்பட்ட பங்கு',
    trendAcrossYears: 'ஆண்டுகளின் போக்கு',
    districtRankingByStress: 'அழுத்த அடிப்படையிலான மாவட்ட தரவரிசை',
    stations: 'நிலையங்கள்',
    salinity: 'உப்பு அளவு',
    salinityOverview: 'உப்பு அளவு மேலோட்டம்',
    totalMonitoredStations: 'மொத்த கண்காணிப்பு நிலையங்கள்',
    interventionZones: 'தலையீட்டு பகுதிகள்',
    roleView: 'பங்கு சார்ந்த காட்சி',
    purificationRecommendations: 'சுத்திகரிப்பு பரிந்துரைகள்',
    latestMeasurement: 'சமீபத்திய அளவீடு',
  },
};

const ROLE_TRANSLATIONS = {
  en: {
    farmer: { label: 'Farmer', subtitle: 'Field-ready groundwater guidance for seasonal decisions.', focus: 'See water stress quickly, monitor recharge trends, and prioritize nearby stations for irrigation planning.', highlights: ['Irrigation timing', 'Village alerts', 'Recharge health'] },
    policymaker: { label: 'Policy Maker', subtitle: 'Regional oversight for allocation, intervention, and compliance.', focus: 'Track critical districts, compare states, and identify zones that need regulation or support programs.', highlights: ['District summaries', 'Critical alerts', 'Intervention planning'] },
    researcher: { label: 'Researcher', subtitle: 'Analytical access for trends, anomalies, and recharge studies.', focus: 'Dive into station-level patterns, export datasets, and inspect fluctuation, recharge, and depletion signals.', highlights: ['Trend analysis', 'CSV exports', 'Station drill-downs'] },
  },
  hi: {
    farmer: { label: 'किसान', subtitle: 'मौसमी निर्णयों के लिए खेत-स्तर भूजल मार्गदर्शन।', focus: 'जल तनाव जल्दी देखें, रिचार्ज रुझानों पर नज़र रखें और सिंचाई योजना के लिए नज़दीकी स्टेशनों को प्राथमिकता दें।', highlights: ['सिंचाई समय', 'गांव अलर्ट', 'रिचार्ज स्थिति'] },
    policymaker: { label: 'नीति निर्माता', subtitle: 'आवंटन, हस्तक्षेप और अनुपालन के लिए क्षेत्रीय निगरानी।', focus: 'गंभीर जिलों को ट्रैक करें, राज्यों की तुलना करें और उन क्षेत्रों की पहचान करें जिन्हें नियम या सहायता कार्यक्रम चाहिए।', highlights: ['जिला सारांश', 'गंभीर अलर्ट', 'हस्तक्षेप योजना'] },
    researcher: { label: 'शोधकर्ता', subtitle: 'रुझान, विसंगति और रिचार्ज अध्ययन के लिए विश्लेषणात्मक पहुँच।', focus: 'स्टेशन-स्तर पैटर्न देखें, डेटा निर्यात करें और उतार-चढ़ाव, रिचार्ज तथा क्षय संकेतों की जाँच करें।', highlights: ['रुझान विश्लेषण', 'CSV निर्यात', 'स्टेशन विवरण'] },
  },
  ta: {
    farmer: { label: 'விவசாயி', subtitle: 'பருவகால முடிவுகளுக்கான நிலத்தடி நீர் வழிகாட்டல்.', focus: 'நீர் அழுத்தத்தை விரைவாக காணவும், ரீசார்ஜ் போக்குகளை கண்காணிக்கவும், பாசனத்திற்கான அருகிலுள்ள நிலையங்களை முன்னுரிமைப்படுத்தவும்.', highlights: ['பாசன நேரம்', 'கிராம எச்சரிக்கை', 'ரீசார்ஜ் நிலை'] },
    policymaker: { label: 'கொள்கை அமைப்பாளர்', subtitle: 'ஒதுக்கீடு, தலையீடு மற்றும் இணக்கத்திற்கான பிராந்திய கண்காணிப்பு.', focus: 'கடுமையான மாவட்டங்களை கண்காணிக்கவும், மாநிலங்களை ஒப்பிடவும் மற்றும் கட்டுப்பாடு அல்லது ஆதரவு தேவைப்படும் பகுதிகளை கண்டறியவும்.', highlights: ['மாவட்ட சுருக்கம்', 'கடுமையான எச்சரிக்கை', 'தலையீட்டு திட்டம்'] },
    researcher: { label: 'ஆய்வாளர்', subtitle: 'போக்குகள், சீர்மாறுகள் மற்றும் ரீசார்ஜ் ஆய்வுகளுக்கான பகுப்பாய்வு அணுகல்.', focus: 'நிலைய அளவிலான வடிவங்களைப் பாருங்கள், தரவை ஏற்றுமதி செய்யுங்கள் மற்றும் மாற்றம், ரீசார்ஜ், இழப்பு சிக்னல்களை ஆய்வு செய்யுங்கள்.', highlights: ['போக்கு பகுப்பாய்வு', 'CSV ஏற்றுமதி', 'நிலைய விவரம்'] },
  },
};

function translate(language, key, vars = {}) {
  const template = TRANSLATIONS[language]?.[key] || TRANSLATIONS.en[key] || key;
  return template.replace(/\{(\w+)\}/g, (_, token) => vars[token] ?? '');
}

function getLocalizedRoleConfig(language) {
  return Object.fromEntries(
    Object.entries(ROLE_CONFIG).map(([key, role]) => [
      key,
      {
        ...role,
        ...ROLE_TRANSLATIONS[language]?.[key],
      },
    ])
  );
}

function getPasswordValidation(password) {
  return {
    minLength: password.length >= 8,
    mixedCase: /[a-z]/.test(password) && /[A-Z]/.test(password),
    number: /\d/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
}

function OceanCursor() {
  const canvasRef = useRef(null);
  const ripples = useRef([]);
  const mouse = useRef({ x: 0, y: 0 });
  const animRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize();
    window.addEventListener('resize', resize);
    const onMove = (e) => {
      mouse.current = { x: e.clientX, y: e.clientY };
      if (Math.random() > 0.6) {
        ripples.current.push({ x: e.clientX, y: e.clientY, r: 0, maxR: 60 + Math.random() * 80, alpha: 0.4 + Math.random() * 0.3, speed: 1.2 + Math.random() * 1.5 });
        if (ripples.current.length > 25) ripples.current.shift();
      }
    };
    const onClick = (e) => {
      for (let i = 0; i < 5; i++) ripples.current.push({ x: e.clientX, y: e.clientY, r: 0, maxR: 80 + i * 40, alpha: 0.6, speed: 2 + i * 0.5 });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('click', onClick);
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const grad = ctx.createRadialGradient(mouse.current.x, mouse.current.y, 0, mouse.current.x, mouse.current.y, 12);
      grad.addColorStop(0, 'rgba(0,200,255,0.9)'); grad.addColorStop(1, 'rgba(0,200,255,0)');
      ctx.beginPath(); ctx.arc(mouse.current.x, mouse.current.y, 12, 0, Math.PI * 2); ctx.fillStyle = grad; ctx.fill();
      ripples.current = ripples.current.filter(rip => {
        rip.r += rip.speed; rip.alpha *= 0.96;
        if (rip.r >= rip.maxR || rip.alpha < 0.01) return false;
        ctx.beginPath(); ctx.arc(rip.x, rip.y, rip.r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(0,200,255,${rip.alpha})`; ctx.lineWidth = 1.5; ctx.stroke();
        return true;
      });
      animRef.current = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(animRef.current); window.removeEventListener('resize', resize); window.removeEventListener('mousemove', onMove); window.removeEventListener('click', onClick); };
  }, []);
  return <canvas ref={canvasRef} className="ocean-canvas" />;
}

function Counter({ value }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    let start = 0; const end = parseInt(value) || 0; if (!end) return;
    const step = Math.ceil(end / 40);
    const timer = setInterval(() => { start += step; if (start >= end) { setDisplay(end); clearInterval(timer); } else setDisplay(start); }, 30);
    return () => clearInterval(timer);
  }, [value]);
  return <>{display.toLocaleString()}</>;
}

function StationDot({ station, onClick, onHover, onLeave, selected, showLabel }) {
  const s = STATUS[station.status] || STATUS.unknown;
  const minLon = 68, maxLon = 98;
  const minLat = 6, maxLat = 38;
  if (station.longitude == null || station.latitude == null) return null;
  const x = ((station.longitude - minLon) / (maxLon - minLon)) * 430 + 92;
  const y = ((maxLat - station.latitude) / (maxLat - minLat)) * 650 + 34;
  const label = station.station_name || station.location_name || station.district || station.station_id;
  return (
    <g
      onClick={() => onClick(station)}
      onMouseEnter={() => onHover(station)}
      onMouseLeave={onLeave}
      style={{ cursor: 'pointer' }}
    >
      <title>{label}</title>
      <circle cx={x} cy={y} r={12} fill="transparent" />
      {selected && <circle cx={x} cy={y} r={14} fill="none" stroke={s.color} strokeWidth={2} opacity={0.5}><animate attributeName="r" values="10;18;10" dur="2s" repeatCount="indefinite" /><animate attributeName="opacity" values="0.5;0.1;0.5" dur="2s" repeatCount="indefinite" /></circle>}
      <circle cx={x} cy={y} r={selected ? 6 : 4} fill={s.color} opacity={0.9} filter={selected ? 'url(#glow)' : 'none'} />
      {showLabel && (
        <g transform={`translate(${x + 10},${y - 8})`}>
          <rect x="0" y="-13" width="140" height="20" rx="4" fill="#041328dd" stroke={s.color} strokeWidth="0.8" />
          <text x="6" y="1" fill="#c8dff0" fontSize="10" fontFamily="'DM Mono',monospace">
            {label.length > 24 ? `${label.slice(0, 24)}...` : label}
          </text>
        </g>
      )}
    </g>
  );
}

function IndiaMap({ stations, onSelect, selected }) {
  const [hoveredId, setHoveredId] = useState(null);
  const showAllLabels = stations.length > 0 && stations.length <= 120;
  return (
    <svg viewBox="0 0 666.66669 777.33331" className="india-map">
      <defs>
        <filter id="glow"><feGaussianBlur stdDeviation="3" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <radialGradient id="mapBg" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#0a2040" /><stop offset="100%" stopColor="#050d1a" /></radialGradient>
      </defs>
      <rect width="666.66669" height="777.33331" fill="url(#mapBg)" rx="12" />
      <image href={indiaOutline} x="0" y="0" width="666.66669" height="777.33331" preserveAspectRatio="xMidYMid meet" />
      {[0.25,0.5,0.75].map(t => (
        <React.Fragment key={t}>
          <line x1={48 + t * 560} y1="28" x2={48 + t * 560} y2="748" stroke="#0c2a45" strokeWidth="1.4" strokeDasharray="4,10" />
          <line x1="48" y1={28 + t * 720} x2="618" y2={28 + t * 720} stroke="#0c2a45" strokeWidth="1.4" strokeDasharray="4,10" />
        </React.Fragment>
      ))}
      {stations.map(s => (
        <StationDot
          key={s.station_id}
          station={s}
          onClick={onSelect}
          onHover={() => setHoveredId(s.station_id)}
          onLeave={() => setHoveredId(null)}
          selected={selected?.station_id === s.station_id}
          showLabel={showAllLabels || selected?.station_id === s.station_id || hoveredId === s.station_id}
        />
      ))}
      {Object.entries(STATUS).filter(([k]) => k !== 'unknown').map(([key,val],i) => (
        <g key={key} transform={`translate(28,${620 + i * 28})`}>
          <circle cx="10" cy="10" r="7" fill={val.color} />
          <text x="28" y="15" fill="#8ab4d4" fontSize="15" fontFamily="'DM Mono',monospace">{val.label}</text>
        </g>
      ))}
    </svg>
  );
}

function Sparkline({ data, color = '#00c8ff' }) {
  if (!data || data.length < 2) return <div className="sparkline-empty">No trend data</div>;
  const vals = data.map(d => d.avg_level_m || 0);
  const min = Math.min(...vals), max = Math.max(...vals), range = max - min || 1;
  const w = 280, h = 60;
  const pts = vals.map((v,i) => `${(i/(vals.length-1))*w},${h-((v-min)/range)*(h-10)-5}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="sparkline">
      <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity="0.3" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <polygon points={`0,${h} ${pts} ${w},${h}`} fill="url(#sg)" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" />
    </svg>
  );
}

// ── Last updated timestamp ─────────────────────────────────────
function formatPct(value) {
  return `${Number(value || 0).toFixed(1)}%`;
}

function LanguageSelector({ language, onChange }) {
  return (
    <label className="language-switcher">
      <span>{translate(language, 'language')}</span>
      <select value={language} onChange={(event) => onChange(event.target.value)}>
        {LANGUAGE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

function SalinityPanel({ data, language, roleMeta, onSelectStation }) {
  if (!data) {
    return <div className="panel district-panel-empty">Loading salinity data...</div>;
  }

  const summary = data.summary || {};
  const stations = data.stations || [];
  const topStations = stations.slice(0, 8);
  const roleView = data.role_view || {};

  return (
    <div className="salinity-panel">
      <section className="salinity-hero">
        <div>
          <div className="district-kicker">{translate(language, 'salinity')}</div>
          <h2>{translate(language, 'salinityOverview')}</h2>
          <p>{roleMeta.focus}</p>
        </div>
        <div className="salinity-metrics">
          <div className="district-metric-card">
            <span>{translate(language, 'totalMonitoredStations')}</span>
            <strong>{summary.total_stations || 0}</strong>
          </div>
          <div className="district-metric-card">
            <span>{translate(language, 'interventionZones')}</span>
            <strong>{(summary.intervention_zones || []).length}</strong>
          </div>
          <div className="district-metric-card">
            <span>High salinity</span>
            <strong>{summary.status_counts?.high_salinity || 0}</strong>
          </div>
        </div>
      </section>

      <div className="salinity-layout">
        <section className="panel salinity-stations-card">
          <div className="panel-title">
            <span>{translate(language, 'latestMeasurement')}</span>
            <span className="panel-count">{topStations.length}</span>
          </div>
          <div className="salinity-station-list">
            {topStations.map((station) => (
              <button key={station.station_id} type="button" className="salinity-station-row" onClick={() => onSelectStation(station)}>
                <div>
                  <strong>{station.station_name}</strong>
                  <div className="salinity-station-meta">{station.district} · {station.state}</div>
                </div>
                <div className="salinity-reading">
                  <span>{station.latest_measurement?.classification?.label}</span>
                  <strong>{station.latest_measurement?.ec_us_cm} EC</strong>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="panel salinity-role-card">
          <div className="panel-title">
            <span>{translate(language, 'roleView')}</span>
            <span className="panel-count">{roleMeta.label}</span>
          </div>
          {data.role === 'farmer' && (
            <div className="salinity-role-list">
              {(roleView.alerts || []).slice(0, 5).map((item) => (
                <div key={item.station_id} className="salinity-role-item">
                  <strong>{item.station_name}</strong>
                  <p>{item.message}</p>
                  <span>{item.action_suggestion}</span>
                </div>
              ))}
            </div>
          )}
          {data.role === 'policymaker' && (
            <div className="salinity-role-list">
              {(roleView.area_summary?.intervention_zones || []).slice(0, 6).map((zone) => (
                <div key={zone.district} className="salinity-role-item">
                  <strong>{zone.district}</strong>
                  <p>Avg EC: {zone.avg_ec_us_cm}</p>
                  <span>{zone.severity}</span>
                </div>
              ))}
            </div>
          )}
          {data.role === 'researcher' && (
            <div className="salinity-role-list">
              {(roleView.dataset || []).slice(0, 6).map((item) => (
                <div key={item.station_id} className="salinity-role-item">
                  <strong>{item.station_id}</strong>
                  <p>{item.district}</p>
                  <span>{item.ec_us_cm} EC · {item.classification}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="panel salinity-recommendations-card">
        <div className="panel-title">
          <span>{translate(language, 'purificationRecommendations')}</span>
          <span className="panel-count">{topStations[0]?.purification_recommendations?.length || 0}</span>
        </div>
        <div className="salinity-recommendations">
          {(topStations[0]?.purification_recommendations || []).map((item) => (
            <div key={item} className="salinity-pill">{item}</div>
          ))}
        </div>
      </section>
    </div>
  );
}

function DistrictDepthPanel({
  overview,
  summary,
  detail,
  selectedYear,
  loading,
  onYearChange,
  onDistrictSelect,
  language,
}) {
  if (!overview || !summary) {
    return <div className="panel district-panel-empty">Loading district depth dataset...</div>;
  }

  const latestSummary = summary.summary;
  const focusDistrict = detail?.latest || summary.districts[0];

  return (
    <div className="district-panel">
      <section className="district-hero">
        <div>
          <div className="district-kicker">{translate(language, 'districtAnalytics', { region: overview.region })}</div>
          <h2>{translate(language, 'historicalGroundwaterDepthDistribution')}</h2>
          <p>{translate(language, 'districtDepthSubtitle')}</p>
        </div>
        <div className="district-actions">
          <label className="district-year-select">
            <span>{translate(language, 'year')}</span>
            <select value={selectedYear} onChange={(event) => onYearChange(Number(event.target.value))}>
              {overview.years.map((year) => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="district-metrics">
        <div className="district-metric-card">
          <span>{translate(language, 'districtsCovered')}</span>
          <strong>{overview.district_count}</strong>
        </div>
        <div className="district-metric-card">
          <span>{translate(language, 'stationsInYear', { year: selectedYear })}</span>
          <strong>{latestSummary.station_count}</strong>
        </div>
        <div className="district-metric-card">
          <span>{translate(language, 'criticalShare')}</span>
          <strong>{formatPct(latestSummary.critical_share)}</strong>
        </div>
        <div className="district-metric-card">
          <span>{translate(language, 'mostStressedDistrict')}</span>
          <strong>{overview.top_stressed_district.district}</strong>
        </div>
      </section>

      <div className="district-layout">
        <section className="panel district-overview-card">
          <div className="panel-title">
            <span>{translate(language, 'yearSnapshot')}</span>
            <span className="panel-count">{selectedYear}</span>
          </div>
          <div className="district-bucket-list">
            {latestSummary.buckets.map((bucket) => (
              <div key={bucket.key} className="district-bucket-row">
                <div className="district-bucket-meta">
                  <strong>{bucket.label}</strong>
                  <span>{bucket.count} stations</span>
                </div>
                <div className="district-bucket-bar">
                  <div className="district-bucket-fill" style={{ width: `${bucket.percentage}%` }} />
                </div>
                <div className="district-bucket-pct">{formatPct(bucket.percentage)}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="panel district-focus-card">
          <div className="panel-title">
            <span>{translate(language, 'districtFocus')}</span>
            <span className="panel-count">{focusDistrict?.district || translate(language, 'selectDistrict')}</span>
          </div>
          {focusDistrict ? (
            <>
              <div className="district-focus-grid">
                <div className="district-focus-stat">
                  <span>{translate(language, 'dominantBand')}</span>
                  <strong>{focusDistrict.dominant_bucket}</strong>
                </div>
                <div className="district-focus-stat">
                  <span>{translate(language, 'shallowShare')}</span>
                  <strong>{formatPct(focusDistrict.shallow_share)}</strong>
                </div>
                <div className="district-focus-stat">
                  <span>{translate(language, 'stressedShare')}</span>
                  <strong>{formatPct(focusDistrict.stressed_share)}</strong>
                </div>
                <div className="district-focus-stat">
                  <span>{translate(language, 'criticalShare')}</span>
                  <strong>{formatPct(focusDistrict.critical_share)}</strong>
                </div>
              </div>
              {detail && (
                <div className="district-trend">
                  <div className="district-trend-title">{translate(language, 'trendAcrossYears')}</div>
                  <div className="district-trend-list">
                    {detail.trend.map((item) => (
                      <button
                        type="button"
                        key={`${item.district}-${item.year}`}
                        className={`district-trend-item ${item.year === selectedYear ? 'active' : ''}`}
                        onClick={() => onYearChange(item.year)}
                      >
                        <span>{item.year}</span>
                        <strong>{formatPct(item.critical_share)}</strong>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="district-panel-empty">Choose a district to inspect its year-by-year depth mix.</div>
          )}
        </section>
      </div>

      <section className="panel district-table-card">
        <div className="panel-title">
          <span>{translate(language, 'districtRankingByStress')}</span>
          <span className="panel-count">{summary.district_count} districts</span>
        </div>
        <div className="district-table">
          <div className="district-table-head">
            <span>District</span>
            <span>{translate(language, 'stations')}</span>
            <span>{translate(language, 'dominantBand')}</span>
            <span>{translate(language, 'stressedShare')}</span>
            <span>{translate(language, 'criticalShare')}</span>
          </div>
          <div className="district-table-body">
            {summary.districts.map((row) => (
              <button
                type="button"
                key={`${row.district}-${row.year}`}
                className={`district-table-row ${detail?.district === row.district ? 'active' : ''}`}
                onClick={() => onDistrictSelect(row.district)}
                disabled={loading}
              >
                <span>{row.district}</span>
                <span>{row.station_count}</span>
                <span>{row.dominant_bucket}</span>
                <span>{formatPct(row.stressed_share)}</span>
                <span>{formatPct(row.critical_share)}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function LiveClock() {
  const [time, setTime] = useState('');
  useEffect(() => {
    const update = () => setTime(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
    update();
    const t = setInterval(update, 60000);
    return () => clearInterval(t);
  }, []);
  return <>{time}</>;
}

function LoginScreen({
  mode,
  form,
  selectedRole,
  error,
  loading,
  onModeChange,
  onRoleSelect,
  onChange,
  onSubmit,
  language,
  onLanguageChange,
  localizedRoles,
}) {
  const passwordChecks = getPasswordValidation(form.password);
  const isSignup = mode === 'signup';

  return (
    <div className="login-shell">
      <OceanCursor />
      <div className="login-ambient login-ambient-one" />
      <div className="login-ambient login-ambient-two" />
      <div className="login-layout">
        <section className="login-hero">
          <div className="login-badge">{translate(language, 'accessPortal')}</div>
          <LanguageSelector language={language} onChange={onLanguageChange} />
          <h1>{translate(language, 'loginHeroTitle')}</h1>
          <p>{translate(language, 'loginHeroSubtitle')}</p>
          <div className="login-role-preview">
            {Object.entries(localizedRoles).map(([key, role]) => (
              <button
                key={key}
                type="button"
                className={`role-card ${selectedRole === key ? 'active' : ''}`}
                style={{ '--role-accent': role.accent }}
                onClick={() => onRoleSelect(key)}
              >
                <div className="role-card-top">
                  <span className="role-icon">{role.icon}</span>
                  <span className="role-title">{role.label}</span>
                </div>
                <p>{role.subtitle}</p>
                <div className="role-tags">
                  {role.highlights.map((highlight) => <span key={highlight}>{highlight}</span>)}
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="login-panel">
          <div className="login-panel-header">
            <span className="login-panel-kicker">{translate(language, 'secureSignIn')}</span>
            <h2>{isSignup ? translate(language, 'createAccountTitle') : translate(language, 'continueToAquaVue')}</h2>
            <p>{localizedRoles[selectedRole].focus}</p>
          </div>

          <div className="auth-mode-switch">
            <button type="button" className={`auth-mode-btn ${mode === 'login' ? 'active' : ''}`} onClick={() => onModeChange('login')}>
              {translate(language, 'login')}
            </button>
            <button type="button" className={`auth-mode-btn ${mode === 'signup' ? 'active' : ''}`} onClick={() => onModeChange('signup')}>
              {translate(language, 'signUp')}
            </button>
          </div>

          <form className="login-form" onSubmit={onSubmit}>
            {isSignup && (
              <label className="login-label">
                <span>{translate(language, 'fullName')}</span>
                <input type="text" name="name" value={form.name} onChange={onChange} placeholder={translate(language, 'enterYourName')} required />
              </label>
            )}
            <label className="login-label">
              <span>{translate(language, 'email')}</span>
              <input type="email" name="email" value={form.email} onChange={onChange} placeholder="name@example.com" required />
            </label>
            <label className="login-label">
              <span>{translate(language, 'password')}</span>
              <input type="password" name="password" value={form.password} onChange={onChange} placeholder={translate(language, 'enterPassword')} required />
            </label>
            {isSignup && (
              <>
                <label className="login-label">
                  <span>{translate(language, 'confirmPassword')}</span>
                  <input type="password" name="confirmPassword" value={form.confirmPassword} onChange={onChange} placeholder={translate(language, 'confirmPassword')} required />
                </label>
                <div className="password-checklist">
                  <span className={passwordChecks.minLength ? 'pass' : ''}>8+ characters</span>
                  <span className={passwordChecks.mixedCase ? 'pass' : ''}>Upper and lower case</span>
                  <span className={passwordChecks.number ? 'pass' : ''}>At least one number</span>
                  <span className={passwordChecks.special ? 'pass' : ''}>At least one special character</span>
                </div>
              </>
            )}

            <div className="login-helper">
              <span>{translate(language, 'selectedRole')}</span>
              <strong>{localizedRoles[selectedRole].label}</strong>
            </div>

            {error && <div className="auth-error">{error}</div>}

            <button type="submit" className="login-submit" style={{ '--role-accent': localizedRoles[selectedRole].accent }}>
              {loading ? translate(language, 'pleaseWait') : isSignup ? translate(language, 'createAccount') : translate(language, 'enterDashboard')}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

function UserWorkspace({
  session,
  roleMeta,
  stations,
  alerts,
  lastRefresh,
  profileForm,
  settingsForm,
  activity,
  profileSaving,
  settingsSaving,
  profileMessage,
  settingsMessage,
  onProfileChange,
  onSettingsChange,
  onProfileSubmit,
  onSettingsSubmit,
  language,
}) {
  const initials = (session?.user?.full_name || 'Aqua User')
    .split(' ')
    .map(part => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const statusCounts = stations.reduce((acc, station) => {
    acc[station.status] = (acc[station.status] || 0) + 1;
    return acc;
  }, {});

  const dashboardCards = [
    { label: translate(language, 'assignedRole'), value: roleMeta.label, accent: roleMeta.accent },
    { label: translate(language, 'visibleStations'), value: stations.length, accent: '#00c8ff' },
    { label: translate(language, 'trackedAlerts'), value: roleMeta.access.alerts ? alerts.length : translate(language, 'roleLimited'), accent: '#ff6b4a' },
    { label: translate(language, 'defaultLandingTab'), value: session?.user?.dashboard_preference || translate(language, 'workspace'), accent: '#f5c842' },
  ];

  return (
    <div className="workspace-grid">
      <section className="workspace-card profile-card">
        <div className="workspace-card-header">
          <div>
            <div className="workspace-kicker">{translate(language, 'userProfile')}</div>
            <h3>{session.user.full_name}</h3>
          </div>
        </div>
        <div className="profile-hero">
          {session.user.avatar_url ? (
            <img src={session.user.avatar_url} alt={session.user.full_name} className="profile-avatar" />
          ) : (
            <div className="profile-avatar profile-avatar-fallback">{initials}</div>
          )}
          <div className="profile-meta">
            <div>{session.user.email}</div>
            <div>{roleMeta.label}</div>
            <div>Joined {new Date(session.user.created_at).toLocaleDateString('en-IN')}</div>
            {session.user.last_login_at && <div>Last login {new Date(session.user.last_login_at).toLocaleString('en-IN')}</div>}
          </div>
        </div>
        <form className="workspace-form" onSubmit={onProfileSubmit}>
          <label className="login-label">
            <span>{translate(language, 'name')}</span>
            <input type="text" name="full_name" value={profileForm.full_name} onChange={onProfileChange} />
          </label>
          <label className="login-label">
            <span>{translate(language, 'email')}</span>
            <input type="email" name="email" value={profileForm.email} onChange={onProfileChange} />
          </label>
          <label className="login-label">
            <span>{translate(language, 'avatarUrl')}</span>
            <input type="url" name="avatar_url" value={profileForm.avatar_url} onChange={onProfileChange} placeholder="https://example.com/avatar.png" />
          </label>
          {profileMessage && <div className="workspace-message">{profileMessage}</div>}
          <button type="submit" className="login-submit workspace-submit" style={{ '--role-accent': roleMeta.accent }}>
            {profileSaving ? translate(language, 'saving') : translate(language, 'saveProfile')}
          </button>
        </form>
      </section>

      <section className="workspace-card dashboard-card">
        <div className="workspace-card-header">
          <div>
            <div className="workspace-kicker">{translate(language, 'userSpecificDashboard')}</div>
            <h3>{translate(language, 'yourSnapshot')}</h3>
          </div>
        </div>
        <div className="workspace-metrics">
          {dashboardCards.map((card) => (
            <div key={card.label} className="workspace-metric" style={{ '--metric-accent': card.accent }}>
              <span>{card.label}</span>
              <strong>{card.value}</strong>
            </div>
          ))}
        </div>
        <div className="workspace-summary">
          <div className="workspace-summary-title">{translate(language, 'rolePriorities')}</div>
          <p>{roleMeta.focus}</p>
        </div>
        <div className="workspace-status-list">
          {Object.entries(STATUS).filter(([key]) => key !== 'unknown').map(([key, value]) => (
            <div key={key} className="workspace-status-item">
              <span className="workspace-status-dot" style={{ background: value.color }} />
              <span>{value.label}</span>
              <strong>{statusCounts[key] || 0}</strong>
            </div>
          ))}
        </div>
        <div className="workspace-footnote">
          {translate(language, 'lastDataRefresh')}: {lastRefresh ? lastRefresh.toLocaleString('en-IN') : translate(language, 'notYetRefreshed')}
        </div>
      </section>

      <section className="workspace-card settings-card">
        <div className="workspace-card-header">
          <div>
            <div className="workspace-kicker">Account Settings</div>
            <h3>Preferences</h3>
          </div>
        </div>
        <form className="workspace-form" onSubmit={onSettingsSubmit}>
          <label className="login-label">
            <span>Default dashboard tab</span>
            <select name="dashboard_preference" value={settingsForm.dashboard_preference} onChange={onSettingsChange} className="settings-select">
              <option value="workspace">Workspace</option>
              <option value="districts">District Depth</option>
              <option value="map">Live Map</option>
              {roleMeta.access.alerts && <option value="alerts">Alerts</option>}
              {roleMeta.access.ranking && <option value="ranking">Ranking</option>}
              <option value="about">Overview</option>
            </select>
          </label>
          <label className="settings-toggle">
            <input type="checkbox" name="email_notifications" checked={settingsForm.email_notifications} onChange={onSettingsChange} />
            <span>Email notifications</span>
          </label>
          <label className="login-label">
            <span>Alert digest frequency</span>
            <select name="alert_digest" value={settingsForm.alert_digest} onChange={onSettingsChange} className="settings-select">
              <option value="instant">Instant</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </label>
          {settingsMessage && <div className="workspace-message">{settingsMessage}</div>}
          <button type="submit" className="login-submit workspace-submit" style={{ '--role-accent': roleMeta.accent }}>
            {settingsSaving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>
      </section>

      <section className="workspace-card activity-card">
        <div className="workspace-card-header">
          <div>
            <div className="workspace-kicker">Activity Tracking</div>
            <h3>Recent account activity</h3>
          </div>
        </div>
        {activity.length === 0 ? (
          <div className="workspace-empty">No activity has been recorded yet.</div>
        ) : (
          <div className="activity-list">
            {activity.map((item) => (
              <div key={item.id} className="activity-item">
                <div>
                  <div className="activity-action">{item.description}</div>
                  <div className="activity-time">{new Date(item.created_at).toLocaleString('en-IN')}</div>
                </div>
                <span className="activity-badge">{item.action.replace(/_/g, ' ')}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function App() {
  const [language, setLanguage] = useState(() => window.localStorage.getItem(LANGUAGE_KEY) || 'en');
  const [loading, setLoading]   = useState(true);
  const [stations, setStations] = useState([]);
  const [selected, setSelected] = useState(null);
  const [task1, setTask1]       = useState(null);
  const [task2, setTask2]       = useState(null);
  const [task3, setTask3]       = useState(null);
  const [alerts, setAlerts]     = useState([]);
  const [health, setHealth]     = useState(false);
  const [activeTab, setActiveTab]           = useState('map');
  const [taskPage, setTaskPage]             = useState(null);
  const [loadingStation, setLoadingStation] = useState(false);
  const [lastRefresh, setLastRefresh]       = useState(null);
  const [healthMeta, setHealthMeta]         = useState(null);
  const [loginForm, setLoginForm]           = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [authMode, setAuthMode]             = useState('login');
  const [authError, setAuthError]           = useState('');
  const [authLoading, setAuthLoading]       = useState(false);
  const [selectedRole, setSelectedRole]     = useState('farmer');
  const [session, setSession]               = useState(null);
  const [sessionReady, setSessionReady]     = useState(false);
  const [profileForm, setProfileForm]       = useState({ full_name: '', email: '', avatar_url: '' });
  const [settingsForm, setSettingsForm]     = useState({ dashboard_preference: 'workspace', email_notifications: true, alert_digest: 'daily' });
  const [activity, setActivity]             = useState([]);
  const [profileSaving, setProfileSaving]   = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [settingsMessage, setSettingsMessage] = useState('');
  const [districtOverview, setDistrictOverview] = useState(null);
  const [districtSummary, setDistrictSummary] = useState(null);
  const [districtDetail, setDistrictDetail] = useState(null);
  const [districtYear, setDistrictYear] = useState(null);
  const [districtLoading, setDistrictLoading] = useState(false);
  const [salinityData, setSalinityData] = useState(null);

  useEffect(() => {
    window.localStorage.setItem(LANGUAGE_KEY, language);
  }, [language]);

  useEffect(() => {
    const restoreSession = async () => {
      try {
        const stored = window.localStorage.getItem(SESSION_KEY);
        if (!stored) {
          setSessionReady(true);
          setLoading(false);
          return;
        }
        const parsed = JSON.parse(stored);
        if (!parsed?.access_token) {
          window.localStorage.removeItem(SESSION_KEY);
          setSessionReady(true);
          setLoading(false);
          return;
        }

        const meRes = await fetch(`${AUTH_API}/me`, {
          headers: { Authorization: `Bearer ${parsed.access_token}` },
        });

        if (!meRes.ok) {
          window.localStorage.removeItem(SESSION_KEY);
          setSessionReady(true);
          setLoading(false);
          return;
        }

        const user = await meRes.json();
        const nextSession = { ...parsed, user };
        setSession(nextSession);
        setSelectedRole(user.role);
        setProfileForm({
          full_name: user.full_name || '',
          email: user.email || '',
          avatar_url: user.avatar_url || '',
        });
        setSettingsForm({
          dashboard_preference: user.dashboard_preference || 'workspace',
          email_notifications: user.email_notifications ?? true,
          alert_digest: user.alert_digest || 'daily',
        });
        setActiveTab(user.dashboard_preference || 'workspace');
      } catch (e) {
        console.error(e);
        window.localStorage.removeItem(SESSION_KEY);
      } finally {
        setSessionReady(true);
      }
    };

    restoreSession();
  }, []);

  const localizedRoles = getLocalizedRoleConfig(language);
  const roleMeta = localizedRoles[session?.user?.role || selectedRole];
  const displayName = session?.user?.full_name || 'Operator';

  // Assign status from water level if available, else random
  const assignStatus = (s) => {
    const lvl = s.current_level_m || s.water_level_m;
    if (lvl != null) {
      if (lvl < 8)  return { ...s, status: 'safe' };
      if (lvl < 15) return { ...s, status: 'semi_critical' };
      if (lvl < 25) return { ...s, status: 'critical' };
      return { ...s, status: 'over_exploited' };
    }
    return { ...s, status: ['safe','semi_critical','critical','over_exploited'][Math.floor(Math.random()*4)] };
  };

  const apiFetch = useCallback(async (path, options = {}) => {
    const headers = { ...(options.headers || {}) };
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    const response = await fetch(`${API}${path}`, { ...options, headers });
    if (response.status === 401) {
      window.localStorage.removeItem(SESSION_KEY);
      setSession(null);
      setSelected(null);
      setTaskPage(null);
      setActiveTab('map');
      throw new Error('Your session expired. Please log in again.');
    }
    return response;
  }, [session]);

  const loadStations = useCallback(async () => {
    if (!session?.access_token) return;
    try {
      const [hRes, sRes, aRes] = await Promise.all([
        fetch(`${API}/health`),
        apiFetch('/stations'),
        roleMeta.access.alerts ? apiFetch('/alerts') : Promise.resolve({ ok: true, json: async () => ({ alerts: [] }) }),
      ]);
      const hData = await hRes.json(); setHealth(hData.db); setHealthMeta(hData);
      if (sRes.ok) { const d = await sRes.json(); setStations(d.map(assignStatus)); }
      if (aRes.ok) { const d = await aRes.json(); setAlerts(d.alerts || []); }
      setLastRefresh(new Date());
    } catch(e) { console.error(e); }
  }, [apiFetch, roleMeta.access.alerts, session]);

  const loadUserActivity = useCallback(async () => {
    if (!session?.access_token) return;
    try {
      const res = await apiFetch('/auth/activity');
      if (res.ok) {
        const data = await res.json();
        setActivity(data);
      }
    } catch (e) {
      console.error(e);
    }
  }, [apiFetch, session]);

  const loadDistrictDetail = useCallback(async (districtName) => {
    if (!districtName) return;
    try {
      const res = await apiFetch(`/district-depth/district/${encodeURIComponent(districtName)}`);
      if (res.ok) {
        const data = await res.json();
        setDistrictDetail(data);
      }
    } catch (e) {
      console.error(e);
    }
  }, [apiFetch]);

  const loadDistrictDepth = useCallback(async (year) => {
    if (!session?.access_token) return;
    setDistrictLoading(true);
    try {
      const [overviewRes, summaryRes] = await Promise.all([
        apiFetch('/district-depth/overview'),
        apiFetch(year ? `/district-depth/summary?year=${year}` : '/district-depth/summary'),
      ]);

      if (!overviewRes.ok || !summaryRes.ok) {
        return;
      }

      const overviewData = await overviewRes.json();
      const summaryData = await summaryRes.json();
      setDistrictOverview(overviewData);
      setDistrictSummary(summaryData);
      setDistrictYear(summaryData.year);

      const preferredDistrict = districtDetail?.district || summaryData.districts?.[0]?.district;
      if (preferredDistrict) {
        const detailRes = await apiFetch(`/district-depth/district/${encodeURIComponent(preferredDistrict)}`);
        if (detailRes.ok) {
          const detailData = await detailRes.json();
          setDistrictDetail(detailData);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setDistrictLoading(false);
    }
  }, [apiFetch, districtDetail?.district, session]);

  const loadSalinity = useCallback(async () => {
    if (!session?.access_token) return;
    try {
      const res = await apiFetch('/salinity');
      if (res.ok) {
        const data = await res.json();
        setSalinityData(data);
      }
    } catch (e) {
      console.error(e);
    }
  }, [apiFetch, session]);

  useEffect(() => {
    if (!sessionReady) return undefined;
    if (!session?.access_token) {
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    loadStations().finally(() => setLoading(false));
    loadUserActivity();
    loadDistrictDepth();
    loadSalinity();
    const interval = setInterval(loadStations, REFRESH_MS);
    return () => clearInterval(interval);
  }, [loadDistrictDepth, loadSalinity, loadStations, loadUserActivity, session, sessionReady]);

  useEffect(() => {
    if ((activeTab === 'ranking' && !roleMeta.access.ranking) || (activeTab === 'alerts' && !roleMeta.access.alerts)) {
      setActiveTab('map');
    }
  }, [activeTab, roleMeta.access.alerts, roleMeta.access.ranking]);

  const selectStation = useCallback(async (station) => {
    setSelected(station); setTask1(null); setTask2(null); setTask3(null);
    setLoadingStation(true); setActiveTab('detail'); setTaskPage(null);
    try {
      const [t1,t2,t3] = await Promise.allSettled([
        apiFetch(`/task1/${station.station_id}?hours=720`).then(r=>r.json()),
        apiFetch(`/task2/${station.station_id}?days=365`).then(r=>r.json()),
        roleMeta.access.task3 ? apiFetch(`/task3/${station.station_id}?days=365`).then(r=>r.json()) : Promise.resolve(null),
      ]);
      if (t1.status==="fulfilled" && !t1.value?.error && !t1.value?.detail && t1.value?.station_id) setTask1(t1.value);
      if (t2.status==="fulfilled" && !t2.value?.detail && !t2.value?.error) setTask2(t2.value);
      if (t3.status==="fulfilled" && t3.value?.current_level_m != null) setTask3(t3.value);
    } catch(e) { console.error(e); }
    setLoadingStation(false);
  }, [apiFetch, roleMeta.access.task3]);

  const statusCounts = stations.reduce((acc,s) => { acc[s.status]=(acc[s.status]||0)+1; return acc; }, {});
  const isDemoMode = healthMeta?.data_mode === 'demo_fallback';
  const isEmptyMode = healthMeta?.data_mode === 'empty';

  const handleLoginChange = (e) => {
    const { name, value } = e.target;
    setLoginForm((prev) => ({ ...prev, [name]: value }));
    setAuthError('');
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    const passwordRules = getPasswordValidation(loginForm.password);
    if (authMode === 'signup') {
      if (loginForm.password !== loginForm.confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
      if (Object.values(passwordRules).some((rule) => !rule)) {
        setAuthError('Password does not meet the required strength checks.');
        return;
      }
    }

    setAuthLoading(true);
    setAuthError('');
    try {
      const endpoint = authMode === 'signup' ? `${AUTH_API}/signup` : `${AUTH_API}/login`;
      const payload = authMode === 'signup'
        ? { full_name: loginForm.name.trim(), email: loginForm.email.trim(), password: loginForm.password, role: selectedRole }
        : { email: loginForm.email.trim(), password: loginForm.password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.detail || 'Authentication failed.');
        return;
      }

      const nextSession = {
        access_token: data.access_token,
        token_type: data.token_type,
        expires_in: data.expires_in,
        user: data.user,
      };
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
      setSession(nextSession);
      setSelectedRole(data.user.role);
      setProfileForm({
        full_name: data.user.full_name || '',
        email: data.user.email || '',
        avatar_url: data.user.avatar_url || '',
      });
      setSettingsForm({
        dashboard_preference: data.user.dashboard_preference || 'workspace',
        email_notifications: data.user.email_notifications ?? true,
        alert_digest: data.user.alert_digest || 'daily',
      });
      setActiveTab(data.user.dashboard_preference || 'workspace');
      setLoginForm({ name: '', email: '', password: '', confirmPassword: '' });
    } catch (err) {
      setAuthError(
        err.message === 'Failed to fetch'
          ? 'Cannot reach the AquaVue API right now. Please wait a few seconds and try again.'
          : (err.message || 'Authentication failed.')
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (session?.access_token) {
        await fetch(`${AUTH_API}/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
      }
    } catch (e) {
      console.error(e);
    }
    window.localStorage.removeItem(SESSION_KEY);
    setSession(null);
    setSelected(null);
    setTaskPage(null);
    setActiveTab('map');
    setAuthMode('login');
    setAuthError('');
  };

  const handleExportCsv = async () => {
    if (!selected) return;
    try {
      const res = await apiFetch(`/export/${selected.station_id}/csv`);
      if (!res.ok) {
        const data = await res.json();
        setAuthError(data.detail || 'Export failed.');
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${selected.station_id}.csv`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      setAuthError(e.message || 'Export failed.');
    }
  };

  const handleProfileChange = (e) => {
    const { name, value } = e.target;
    setProfileForm((prev) => ({ ...prev, [name]: value }));
    setProfileMessage('');
  };

  const handleSettingsChange = (e) => {
    const { name, value, type, checked } = e.target;
    setSettingsForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    setSettingsMessage('');
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMessage('');
    try {
      const res = await apiFetch('/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profileForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileMessage(data.detail || 'Could not update profile.');
        return;
      }
      const nextSession = { ...session, user: data };
      setSession(nextSession);
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
      setProfileMessage('Profile updated successfully.');
      loadUserActivity();
    } catch (err) {
      setProfileMessage(err.message || 'Could not update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSettingsSubmit = async (e) => {
    e.preventDefault();
    setSettingsSaving(true);
    setSettingsMessage('');
    try {
      const res = await apiFetch('/auth/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settingsForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setSettingsMessage(data.detail || 'Could not update settings.');
        return;
      }
      const nextSession = { ...session, user: data };
      setSession(nextSession);
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
      setSettingsMessage('Account settings saved.');
      setActiveTab(data.dashboard_preference || 'workspace');
      loadUserActivity();
    } catch (err) {
      setSettingsMessage(err.message || 'Could not update settings.');
    } finally {
      setSettingsSaving(false);
    }
  };

  if (loading) return (
    <div className="splash"><OceanCursor />
      <div className="splash-inner">
        <div className="splash-logo">💧</div>
        <div className="splash-title">AQUAVUE</div>
        <div className="splash-bar"><div className="splash-fill" /></div>
        <div className="splash-sub">Initialising groundwater intelligence...</div>
      </div>
    </div>
  );

  if (!session) {
    return (
      <LoginScreen
        mode={authMode}
        form={loginForm}
        selectedRole={selectedRole}
        error={authError}
        loading={authLoading}
        onModeChange={setAuthMode}
        onRoleSelect={setSelectedRole}
        onChange={handleLoginChange}
        onSubmit={handleLoginSubmit}
        language={language}
        onLanguageChange={setLanguage}
        localizedRoles={localizedRoles}
      />
    );
  }

  if (taskPage === 'task1' && selected) return <div className="app"><OceanCursor /><div className="main" style={{paddingTop:'1.5rem'}}><Task1Detail station={selected} onBack={() => setTaskPage(null)} /></div></div>;
  if (taskPage === 'task2' && selected) return <div className="app"><OceanCursor /><div className="main" style={{paddingTop:'1.5rem'}}><Task2Detail station={selected} onBack={() => setTaskPage(null)} /></div></div>;
  if (taskPage === 'task3' && selected && roleMeta.access.task3) return <div className="app"><OceanCursor /><div className="main" style={{paddingTop:'1.5rem'}}><Task3Detail station={selected} onBack={() => setTaskPage(null)} /></div></div>;

  return (
    <div className="app">
      <OceanCursor />

      <header className="header">
        <div className="header-left">
          <span className="logo-icon">💧</span>
          <div><div className="logo-text">AQUAVUE</div><div className="logo-sub">Groundwater Intelligence Platform</div></div>
        </div>
        <div className="header-stats">
          <div className="hstat"><span className="hstat-val"><Counter value={stations.length} /></span><span className="hstat-lbl">Stations</span></div>
          <div className="hstat"><span className="hstat-val" style={{color: alerts.length > 0 ? '#ff6b4a' : '#00e5a0'}}><Counter value={alerts.length} /></span><span className="hstat-lbl">Alerts</span></div>
          <div className="hstat"><span className="hstat-val"><LiveClock /></span><span className="hstat-lbl">Last Update</span></div>
          <button className="refresh-btn" onClick={loadStations} title="Refresh now">↻</button>
        </div>
        <div className="header-right">
          <LanguageSelector language={language} onChange={setLanguage} />
          <div className="user-chip" style={{ '--role-accent': roleMeta.accent }}>
            <div className="user-chip-name">{displayName}</div>
            <div className="user-chip-role">{roleMeta.label}</div>
          </div>
          {isDemoMode && <div className="source-badge demo">{translate(language, 'fallbackDemoData')}</div>}
          {isEmptyMode && <div className="source-badge empty">{translate(language, 'waitingForData')}</div>}
          <div className={`db-status ${health?'online':'offline'}`}><span className="db-dot" />{health?translate(language, 'dbConnected'):translate(language, 'dbOffline')}</div>
          <div className="badge">CGWB · Problem #25068</div>
          <button className="logout-btn" onClick={handleLogout}>{translate(language, 'logOut')}</button>
        </div>
      </header>

      <section className="role-banner" style={{ '--role-accent': roleMeta.accent }}>
        <div>
          <div className="role-banner-kicker">{roleMeta.label} {translate(language, 'workspace')}</div>
          <div className="role-banner-title">{translate(language, 'welcomeBack', { name: displayName })}</div>
        </div>
        <p>{roleMeta.focus}</p>
      </section>

      {isDemoMode && (
        <div className="source-banner">
          Public source APIs are unstable right now, so this run is using resilient fallback demo data for a reliable end-to-end walkthrough.
        </div>
      )}
      {isEmptyMode && (
        <div className="source-banner empty">
          Data is still loading into the database. Wait for the scraper to finish its first run, then refresh the page.
        </div>
      )}

      <nav className="nav">
        {[
          {id:'workspace',label:translate(language, 'myWorkspace')},
          {id:'districts',label:translate(language, 'districtDepth')},
          {id:'salinity',label:translate(language, 'salinity')},
          {id:'map',    label:translate(language, 'liveMap')},
          {id:'ranking',label:translate(language, 'stateRanking')},
          {id:'alerts', label:`${translate(language, 'alerts')}${alerts.length>0?` (${alerts.length})`:''}`},
          {id:'about',  label:translate(language, 'overview')},
        ].map(tab => {
          if ((tab.id === 'ranking' && !roleMeta.access.ranking) || (tab.id === 'alerts' && !roleMeta.access.alerts)) return null;
          return (
          <button key={tab.id} className={`nav-btn ${activeTab===tab.id?'active':''}`}
            onClick={() => setActiveTab(tab.id)}>{tab.label}</button>
          );
        })}
        {selected && (
          <button className={`nav-btn ${activeTab==='detail'?'active':''}`}
            onClick={() => { setActiveTab('detail'); setTaskPage(null); }}>
            🔍 {selected.station_name || selected.station_id}
          </button>
        )}
      </nav>

      <main className="main">

        {activeTab === 'workspace' && (
          <UserWorkspace
            session={session}
            roleMeta={roleMeta}
            stations={stations}
            alerts={alerts}
            lastRefresh={lastRefresh}
            profileForm={profileForm}
            settingsForm={settingsForm}
            activity={activity}
            profileSaving={profileSaving}
            settingsSaving={settingsSaving}
            profileMessage={profileMessage}
            settingsMessage={settingsMessage}
            onProfileChange={handleProfileChange}
            onSettingsChange={handleSettingsChange}
            onProfileSubmit={handleProfileSubmit}
            onSettingsSubmit={handleSettingsSubmit}
            language={language}
          />
        )}

        {activeTab === 'districts' && (
          <DistrictDepthPanel
            overview={districtOverview}
            summary={districtSummary}
            detail={districtDetail}
            selectedYear={districtYear || districtOverview?.latest_year}
            loading={districtLoading}
            onYearChange={loadDistrictDepth}
            onDistrictSelect={loadDistrictDetail}
            language={language}
          />
        )}

        {activeTab === 'salinity' && (
          <SalinityPanel
            data={salinityData}
            language={language}
            roleMeta={roleMeta}
            onSelectStation={selectStation}
          />
        )}

        {/* MAP */}
        {activeTab === 'map' && (
          <div className="tab-map">
            <div className="map-panel">
              <div className="panel-title"><span>📍 Station Network</span><span className="panel-count">{stations.length} stations</span></div>
              {stations.length > 120 && (
                <div className="map-hint">Hover or click a station dot to see its location name and open details.</div>
              )}
              <IndiaMap stations={stations} onSelect={selectStation} selected={selected} />
              {stations.length === 0 && (
                <div className="map-empty">No station locations loaded yet. Check API/data source and refresh.</div>
              )}
            </div>
            <div className="map-sidebar">
              <div className="panel">
                <div className="panel-title">Zone Status</div>
                <div className="status-grid">
                  {Object.entries(STATUS).filter(([k])=>k!=='unknown').map(([key,val]) => (
                    <div key={key} className="status-item" style={{'--sc':val.color}}>
                      <div className="status-dot" style={{background:val.color,boxShadow:val.glow}} />
                      <div className="status-info"><span className="status-name">{val.label}</span><span className="status-count">{statusCounts[key]||0}</span></div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="panel panel-scroll">
                <div className="panel-title">All Stations</div>
                <div className="station-list">
                  {stations.map(s => { const st=STATUS[s.status]||STATUS.unknown; return (
                    <div key={s.station_id} className={`station-item ${selected?.station_id===s.station_id?'selected':''}`} onClick={() => selectStation(s)}>
                      <div className="si-dot" style={{background:st.color}} />
                      <div className="si-info"><div className="si-name">{s.station_name||s.station_id}</div><div className="si-meta">{s.district} · {s.state}</div></div>
                      <div className="si-level">{s.well_depth_m?`${s.well_depth_m}m`:'—'}</div>
                    </div>
                  ); })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* RANKING */}
        {activeTab === 'ranking' && (
          <StateRanking onSelectStation={selectStation} />
        )}

        {/* DETAIL */}
        {activeTab === 'detail' && selected && (
          <div className="tab-detail">
            <div className="detail-header">
              <div>
                <div className="detail-title">{selected.station_name||selected.station_id}</div>
                <div className="detail-meta">{selected.district} · {selected.state} · {selected.aquifer_type} aquifer</div>
              </div>
              <div className="detail-badges">
                <span className="detail-badge">ID: {selected.station_id}</span>
                {selected.well_depth_m && <span className="detail-badge">Depth: {selected.well_depth_m}m</span>}
                {roleMeta.access.export && <button type="button" onClick={handleExportCsv} className="export-badge">⬇ CSV</button>}
              </div>
            </div>

            {loadingStation ? (
              <div className="loading-row"><div className="pulse-dots"><span/><span/><span/></div><span>Fetching analysis...</span></div>
            ) : (
              <div className="detail-grid">
                {/* Task 1 */}
                <div className="detail-card clickable-card" onClick={() => setTaskPage('task1')}>
                  <div className="dc-header"><span className="dc-icon">📊</span><span className="dc-title">Fluctuation Analysis</span><span className="dc-tag">Task 1</span><span className="dc-arrow">→</span></div>
                  {task1 ? (<>
                    <div className="dc-big">{task1.current_level_m??'—'}<span className="dc-unit">m</span></div>
                    <div className="dc-label">Current Water Level</div>
                    <div className="dc-stats">
                      <div className="dc-stat"><span className={`dc-rate ${task1.rate_per_day>0?'bad':'good'}`}>{task1.rate_per_day>0?'↑':'↓'} {Math.abs(task1.rate_per_day||0).toFixed(3)}m</span><span>per day</span></div>
                      <div className="dc-stat"><span className="dc-val">{task1.trend_direction}</span><span>trend</span></div>
                      <div className="dc-stat"><span className="dc-val">{(task1.seasonal_phase||'').replace('_',' ')}</span><span>season</span></div>
                    </div>
                    {task1.moving_average?.length>0 && <Sparkline data={task1.moving_average} color="#00c8ff" />}
                    {task1.anomalies?.length>0 && <div className="dc-alert">⚠️ {task1.anomalies.length} anomal{task1.anomalies.length===1?'y':'ies'} detected</div>}
                    <div className="dc-click-hint">Click for full analysis →</div>
                  </>) : <div className="dc-empty">No fluctuation data available</div>}
                </div>

                {/* Task 2 */}
                <div className="detail-card clickable-card" onClick={() => setTaskPage('task2')}>
                  <div className="dc-header"><span className="dc-icon">🌧️</span><span className="dc-title">Recharge Estimation</span><span className="dc-tag">Task 2</span><span className="dc-arrow">→</span></div>
                  {task2 ? (<>
                    <div className="dc-big">{(task2.recharge_rate_m_per_day||0).toFixed(4)}<span className="dc-unit">m/day</span></div>
                    <div className="dc-label">Recharge Rate</div>
                    <div className="dc-stats">
                      <div className="dc-stat"><span className="dc-val">{(task2.lag_hours||0).toFixed(1)}h</span><span>lag time</span></div>
                      <div className="dc-stat"><span className="dc-val">{task2.net_recharge_m!=null?`${task2.net_recharge_m>0?'+':''}${task2.net_recharge_m}m`:'—'}</span><span>net recharge</span></div>
                      <div className="dc-stat"><span className="dc-val">{task2.aquifer_type||'—'}</span><span>aquifer</span></div>
                    </div>
                    <div className="zone-badge" style={{color:task2.zone_status==='good_recharge'?'#00e5a0':task2.zone_status==='critically_stressed'?'#ff2d55':'#f5c842'}}>{(task2.zone_status||'').replace(/_/g,' ').toUpperCase()}</div>
                    <div className="dc-click-hint">Click for full analysis →</div>
                  </>) : <div className="dc-empty">No recharge data available</div>}
                </div>

                {/* Task 3 */}
                {roleMeta.access.task3 && <div className="detail-card clickable-card" onClick={() => setTaskPage('task3')}>
                  <div className="dc-header"><span className="dc-icon">🎯</span><span className="dc-title">Resource Evaluation</span><span className="dc-tag">Task 3</span><span className="dc-arrow">→</span></div>
                  {task3 ? (<>
                    <div className="dc-big" style={{color:STATUS[task3.status]?.color}}>{task3.resource_availability_index?.toFixed(1)??'—'}<span className="dc-unit">/100</span></div>
                    <div className="dc-label">Resource Availability Index</div>
                    <div className="rai-bar"><div className="rai-fill" style={{width:`${task3.resource_availability_index||0}%`,background:STATUS[task3.status]?.color||'#4a6fa5'}} /></div>
                    <div className="dc-stats">
                      <div className="dc-stat"><span className="dc-val" style={{color:STATUS[task3.status]?.color}}>{task3.status_label}</span><span>CGWB status</span></div>
                      <div className="dc-stat"><span className="dc-val">{(task3.annual_depletion_rate_m||0).toFixed(3)}m</span><span>depletion/yr</span></div>
                      <div className="dc-stat"><span className="dc-val">{task3.years_to_depletion!=null?`${task3.years_to_depletion}yr`:'♾️'}</span><span>to depletion</span></div>
                    </div>
                    {task3.alert_required && <div className="dc-alert critical">🚨 ALERT: Immediate intervention required</div>}
                    <div className="dc-click-hint">Click for full analysis →</div>
                  </>) : <div className="dc-empty">No evaluation data available</div>}
                </div>}
              </div>
            )}
            {(task1||task3) && <div className="summary-box"><div className="summary-title">📋 Analysis Summary</div><p>{task1?.summary||task3?.summary}</p></div>}
          </div>
        )}

        {/* ALERTS */}
        {activeTab === 'alerts' && (
          <div className="tab-alerts">
            <div className="alerts-header">
              <div className="alerts-title">⚡ {translate(language, 'activeAlerts')}</div>
              <div className="alerts-count">{translate(language, 'stationsRequireAttention', { count: alerts.length })}</div>
            </div>
            {alerts.length===0 ? (
              <div className="no-alerts"><div className="na-icon">✅</div><div className="na-text">{translate(language, 'noActiveAlerts')}</div><div className="na-sub">{translate(language, 'allNormal')}</div></div>
            ) : (
              <div className="alerts-grid">
                {alerts.map((a,i) => (
                  <div key={i} className="alert-card" onClick={() => selectStation(a)}>
                    <div className="ac-header">
                      <span className="ac-id">{a.station_id}</span>
                      <span className={`ac-status ${a.status === 'over_exploited' ? 'severe' : 'critical'}`}>
                        {(a.severity || a.status_label || 'Alert').toString().replace('_', ' ').toUpperCase()}
                      </span>
                    </div>
                    <div className="ac-name">{a.station_name}</div>
                    <div className="ac-meta">{a.district} · {a.state}</div>
                    {a.headline && <div className="ac-headline">{a.headline}</div>}
                    {a.current_level_m && <div className="ac-level">{a.current_level_m}m current level</div>}
                    {a.message && <div className="ac-message">{a.message}</div>}
                    {a.recommended_action && <div className="ac-action">{translate(language, 'actionLabel')}: {a.recommended_action}</div>}
                    {a.anomaly_reason && <div className="ac-reason">{a.anomaly_reason}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* OVERVIEW */}
        {activeTab === 'about' && (
          <div className="tab-about">
            <div className="about-hero">
              <div className="about-title">{translate(language, 'realTimeGroundwaterIntelligence')}</div>
              <div className="about-sub">{translate(language, 'aboutSubtitle')}</div>
            </div>
            <div className="about-grid">
              <div className="about-card"><div className="about-icon">📊</div><div className="about-card-title">Task 1 — Fluctuation</div><p>Rate of water level change per hour, day, week. 7-day moving average trend. Anomaly detection via rolling Z-score (3σ threshold).</p></div>
              <div className="about-card"><div className="about-icon">🌧️</div><div className="about-card-title">Task 2 — Recharge</div><p>Dynamic recharge estimation correlating DWLR readings with IMD rainfall. Pre/post monsoon net recharge. Aquifer-type lag analysis.</p></div>
              <div className="about-card"><div className="about-icon">🎯</div><div className="about-card-title">Task 3 — Evaluation</div><p>CGWB zone classification: Safe / Semi-Critical / Critical / Over-Exploited. Years to depletion. Resource Availability Index (0–100).</p></div>
              <div className="about-card"><div className="about-icon">🏆</div><div className="about-card-title">State Ranking</div><p>All states ranked by average water level and RAI score. District-level drill-down. Export to CSV for further analysis.</p></div>
            </div>
            <div className="cgwb-table">
              <div className="ct-title">CGWB Classification Standards</div>
              <div className="ct-grid">
                {[
                  {status:'safe',          level:'< 8m',   stage:'< 70%',   action:'Monitor regularly'},
                  {status:'semi_critical', level:'8–15m',  stage:'70–90%',  action:'Reduce extraction'},
                  {status:'critical',      level:'15–25m', stage:'90–100%', action:'Strict regulation'},
                  {status:'over_exploited',level:'> 25m',  stage:'> 100%',  action:'Immediate intervention'},
                ].map(row => (
                  <div key={row.status} className="ct-row">
                    <div className="ct-dot" style={{background:STATUS[row.status].color}} />
                    <div className="ct-status" style={{color:STATUS[row.status].color}}>{STATUS[row.status].label}</div>
                    <div className="ct-val">{row.level}</div>
                    <div className="ct-val">{row.stage}</div>
                    <div className="ct-action">{row.action}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

      </main>

      <footer className="footer">
        <span>AQUAVUE · CGWB · Problem Statement #25068</span>
        <span>India-WRIS · IMD · TimescaleDB · FastAPI · React</span>
        <span><a href="https://github.com/Fable98/FOSS-PROJECT" target="_blank" rel="noopener noreferrer">GitHub ↗</a></span>
      </footer>
    </div>
  );
}
