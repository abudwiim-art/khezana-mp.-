export type Channel = {
  id: string;
  title: string;
  reciter: string;
  surah: string;
  src: string;
  ayah: string;
  ayahRef: string;
};

// نصوص الآيات منقولة بالرسم الإملائي المشكول من قاعدة بيانات قرآنية موثقة.
export const CHANNELS: Channel[] = [
  {
    id: "fajr-calm",
    title: "سكينة الفجر",
    reciter: "ماهر المعيقلي",
    surah: "سورة الضحى",
    src: "https://server12.mp3quran.net/maher/093.mp3",
    ayah: "وَلَسَوْفَ يُعْطِيكَ رَبُّكَ فَتَرْضَى",
    ayahRef: "الضحى: ٥",
  },
  {
    id: "night-reflections",
    title: "تأملات الليل",
    reciter: "ياسر الدوسري",
    surah: "سورة الملك",
    src: "https://server11.mp3quran.net/yasser/067.mp3",
    ayah: "الَّذِي خَلَقَ الْمَوْتَ وَالْحَيَاةَ لِيَبْلُوَكُمْ أَيُّكُمْ أَحْسَنُ عَمَلًا وَهُوَ الْعَزِيزُ الْغَفُورُ",
    ayahRef: "الملك: ٢",
  },
  {
    id: "clarity",
    title: "صفاء وتدبر",
    reciter: "مشاري العفاسي",
    surah: "سورة الرحمن",
    src: "https://server8.mp3quran.net/afs/055.mp3",
    ayah: "فَبِأَيِّ آلَاءِ رَبِّكُمَا تُكَذِّبَانِ",
    ayahRef: "الرحمن: ١٣",
  },
  {
    id: "mujawwad",
    title: "تلاوة مجودة",
    reciter: "عبدالباسط عبدالصمد",
    surah: "سورة الفجر",
    src: "https://server7.mp3quran.net/basit/089.mp3",
    ayah: "يَا أَيَّتُهَا النَّفْسُ الْمُطْمَئِنَّةُ ۝٢٧ ارْجِعِي إِلَى رَبِّكِ رَاضِيَةً مَرْضِيَّةً",
    ayahRef: "الفجر: ٢٧ و٢٨",
  },
];

export const DEFAULT_CHANNEL_ID = CHANNELS[0].id;

export function findChannel(id: string | null | undefined): Channel {
  return CHANNELS.find((c) => c.id === id) ?? CHANNELS[0];
}
