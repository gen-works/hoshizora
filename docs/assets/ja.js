"use strict";

globalThis.HoshizoraJapanese = {
  regions: {
    japan: "日本",
    asia: "アジア",
    oceania: "オセアニア",
    europe: "ヨーロッパ",
    north_america: "北米",
    south_america: "南米",
    africa: "アフリカ",
    polar: "極地",
  },
  places: {
    tokyo: ["東京", "東京都新宿区"],
    naha: ["那覇", "沖縄県那覇市"],
    sapporo: ["札幌", "北海道札幌市"],
    osaka: ["大阪", "大阪府大阪市"],
    fukuoka: ["福岡", "福岡県福岡市"],
    seoul: ["ソウル"],
    taipei: ["台北"],
    bangkok: ["バンコク"],
    singapore: ["シンガポール"],
    sydney: ["シドニー"],
    tekapo: ["テカポ"],
    london: ["ロンドン"],
    paris: ["パリ"],
    reykjavik: ["レイキャビク"],
    new_york: ["ニューヨーク"],
    los_angeles: ["ロサンゼルス"],
    honolulu: ["ホノルル"],
    santiago: ["サンティアゴ"],
    ushuaia: ["ウシュアイア"],
    cairo: ["カイロ"],
    cape_town: ["ケープタウン"],
    north_pole: ["北極点"],
    south_pole: ["南極点"],
  },
  bodies: { Sun: "太陽", Moon: "月", Mercury: "水星", Venus: "金星", Mars: "火星", Jupiter: "木星", Saturn: "土星" },
  poles: { north: "天の北極", south: "天の南極" },
  skyStates: {
    day: "昼", civil: "市民薄明", nautical: "航海薄明", astronomical: "天文薄明", night: "夜",
    polarDay: "白夜", polarNight: "極夜",
  },
  missingData: "恒星・星座・観測地点・天体計算のデータを読み込めませんでした。ZIP全体を展開したフォルダから開いてください。",
  noCanvas: "このブラウザでは Canvas を利用できません。",
  drawFailed: "星空の計算または描画に失敗しました。ページを開き直してください。",
  starCount: (count) => `視野内の恒星 ${count} 個`,
  dateLimit: "表示できる日時の範囲の端に達したため、一時停止しました。",
  requestDate: "別の日時を指定するか、日時をリセットしてください。",
  play: "再生",
  pause: "一時停止",
  cardinals: ["北", "東", "南", "西"],
  directions: ["北", "北東", "東", "南東", "南", "南西", "西", "北西"],
  polarShortcuts: ["0°", "東90°", "180°", "西90°"],
  polarLabel(bearing) {
    const degrees = Math.round(bearing) % 360;
    if (degrees === 0 || degrees === 180) return `経度 ${degrees}°`;
    return degrees < 180 ? `東経 ${degrees}°` : `西経 ${360 - degrees}°`;
  },
  date({ year, month, day }) {
    return `${year}年${Number(month)}月${Number(day)}日`;
  },
  coordinates({ latitude, longitude, kind }) {
    const latitudeLabel = latitude < 0 ? "南緯" : "北緯";
    const longitudeLabel = longitude < 0 ? "西経" : "東経";
    const longitudeText = kind === "pole" ? "経度 0°（計算基準）"
      : `${longitudeLabel} ${Math.abs(longitude).toFixed(4)}°`;
    return `${latitudeLabel} ${Math.abs(latitude).toFixed(4)}° / ${longitudeText}`;
  },
  invalidDateTime: "1900〜2100年の有効な日付と時刻を入力してください。",
  invalidDate: "実在する日付を入力してください。",
  missingWallTime: "この地点では、その現地時刻が時差の切り替えで存在しません。別の時刻を指定してください。",
  fillDateTime: "日付と時刻を入力してください。",
  locationOutOfRange: "変更先の現地日付が1900〜2100年の範囲外です。別の日時を指定してください。",
  skyLabel: (name, polar) => `${name}の星空。ドラッグで${polar ? "経線方向" : "方角"}と仰角を変更できます。`,
  selectBearing: (label) => `${label}を向く`,
  skyDirection: "方角を選ぶ",
  polarDirection: "経線方向を選ぶ",
  zenith: "天頂 90°",
  nadir: "天底 −90°",
  altitude: (degrees) => degrees < 0 ? `俯角 ${-degrees}°` : `仰角 ${degrees}°`,
};
