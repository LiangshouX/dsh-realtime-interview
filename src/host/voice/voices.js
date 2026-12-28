/**
 * 模型 → 音色对照表（内部维护，设置页音色下拉的唯一真源）。
 *
 * **为什么要有这张表。** DashScope/CosyVoice 这类模型「每个模型只支持一组特定
 * 音色」——把一个模型的音色填给另一个模型，服务端直接报 InvalidParameter
 * （例如 `[cosyvoice:]Engine error [411]: TTS speak operation failed`）。
 * 所以音色不能让用户随手填，得按当前模型给出**它真正支持的那一组**。
 *
 * **数据来源（权威、完整）：** 阿里云百炼官方 Qwen-Audio-TTS 音色列表
 * （help.aliyun.com/zh/model-studio/qwen-audio-tts-voice-list），按模型分段逐条核对。
 * 注意各模型音色数量差异很大：**plus 是旗舰音色、数量少**（3.0-tts-plus 仅 2 个、
 * 3.1-tts-plus 4 个），**flash 音色多**（3.0-tts-flash 12 个、3.1-tts-flash 139 个）。
 * 「plus 音色少」是模型本身的供给，不是表漏了。音色 id 是功能正确性的关键，
 * label 是给人看的中文名 + 性别。
 *
 * **边界：** 这张表只覆盖**系统音色**。音色复刻 / 音色设计产生的自定义音色
 * 不在表里——那条路尚未实现（见 README「待办」），未知模型/音色回落文本输入。
 *
 * 维护纪律：新增模型 = 在 MODEL_VOICES 里加一组（id 必须来自官方列表）；
 * 前端不许另硬编码一份。
 */

/**
 * 按**模型 id** 精确匹配的系统音色表。
 * 键是模型 id（与 TTS 请求里的 model 一致），值是该模型支持的音色。
 */
const COSYVOICE_V3_VOICES = [
  { id: 'longanyang', label: '龙安洋 · 阳光干练（男）', gender: 'male', groupLabel: '推荐面试官音色' },
  { id: 'longanhuan', label: '龙安欢 · 亲和自然（女）', gender: 'female', groupLabel: '推荐面试官音色' },
]

/** 千问 3 拟人语音大模型（qwen3-tts-flash / realtime 共用 48 个官方系统音色）。 */
const QWEN3_TTS_VOICES = [
  // ── 推荐面试官音色（置顶：自然松弛、吐字清晰、适合技术/HR 对谈） ──
  { id: 'Cherry', label: '芊悦 Cherry · 亲切自然（女 · 默认推荐）', gender: 'female', groupLabel: '推荐面试官音色' },
  { id: 'Ethan', label: '晨煦 Ethan · 阳光沉稳（男 · 推荐）', gender: 'male', groupLabel: '推荐面试官音色' },
  { id: 'Serena', label: '苏瑶 Serena · 温和知性（女）', gender: 'female', groupLabel: '推荐面试官音色' },
  { id: 'Maia', label: '四月 Maia · 知性从容（女）', gender: 'female', groupLabel: '推荐面试官音色' },
  { id: 'Neil', label: '阿闻 Neil · 专业干练主持（男）', gender: 'male', groupLabel: '推荐面试官音色' },
  { id: 'Elias', label: '墨讲师 Elias · 严谨技术讲解（女）', gender: 'female', groupLabel: '推荐面试官音色' },
  { id: 'Kai', label: '凯 Kai · 磁性温和（男）', gender: 'male', groupLabel: '推荐面试官音色' },
  { id: 'Andre', label: '安德雷 Andre · 低沉稳重（男）', gender: 'male', groupLabel: '推荐面试官音色' },
  { id: 'Jennifer', label: 'Jennifer · 英文专业女面试官', gender: 'female', groupLabel: '推荐面试官音色' },
  { id: 'Aiden', label: 'Aiden · 英文阳光男面试官', gender: 'male', groupLabel: '推荐面试官音色' },
  // ── 更多普通话人设 ──
  { id: 'Moon', label: '月白 Moon · 率性利落（男）', gender: 'male', groupLabel: '普通话人设' },
  { id: 'Katerina', label: '卡捷琳娜 Katerina · 成熟御姐（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Bellona', label: '燕铮莺 Bellona · 洪亮清晰（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Eldric Sage', label: '沧明子 · 沉稳睿智长者（男）', gender: 'male', groupLabel: '普通话人设' },
  { id: 'Ryan', label: '甜茶 Ryan · 富有表现力（男）', gender: 'male', groupLabel: '普通话人设' },
  { id: 'Chelsie', label: '千雪 Chelsie · 轻快元气（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Vivian', label: '十三 Vivian · 清亮干脆（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Seren', label: '小婉 Seren · 温和舒缓（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Mia', label: '乖小妹 Mia · 温和柔顺（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Vincent', label: '田叔 Vincent · 醇厚质感（男）', gender: 'male', groupLabel: '普通话人设' },
  { id: 'Arthur', label: '徐大爷 Arthur · 质朴沉稳（男）', gender: 'male', groupLabel: '普通话人设' },
  { id: 'Nofish', label: '不吃鱼 Nofish · 自然松弛（男）', gender: 'male', groupLabel: '普通话人设' },
  { id: 'Momo', label: '茉兔 Momo · 灵动活泼（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Mochi', label: '沙小弥 Mochi · 机敏少年（男）', gender: 'male', groupLabel: '普通话人设' },
  { id: 'Nini', label: '邻家妹妹 Nini（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Stella', label: '阿月 Stella（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Bella', label: '萌宝 Bella（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Bunny', label: '萌小姬 Bunny（女）', gender: 'female', groupLabel: '普通话人设' },
  { id: 'Pip', label: '小皮 Pip（男）', gender: 'male', groupLabel: '普通话人设' },
  // ── 外语与国际化 ──
  { id: 'Sohee', label: '素熙 Sohee · 温柔韩语风（女）', gender: 'female', groupLabel: '多语种与国际' },
  { id: 'Ono Anna', label: '小野杏 Ono Anna · 日语风（女）', gender: 'female', groupLabel: '多语种与国际' },
  { id: 'Lenn', label: '莱恩 Lenn · 理性德语风（男）', gender: 'male', groupLabel: '多语种与国际' },
  { id: 'Emilien', label: '埃米尔安 Emilien · 法语风（男）', gender: 'male', groupLabel: '多语种与国际' },
  { id: 'Bodega', label: '博德加 Bodega · 西语风（男）', gender: 'male', groupLabel: '多语种与国际' },
  { id: 'Sonrisa', label: '索尼莎 Sonrisa · 拉美西语风（女）', gender: 'female', groupLabel: '多语种与国际' },
  { id: 'Alek', label: '阿列克 Alek · 俄语风（男）', gender: 'male', groupLabel: '多语种与国际' },
  { id: 'Dolce', label: '多尔切 Dolce · 意语风（男）', gender: 'male', groupLabel: '多语种与国际' },
  { id: 'Radio Gol', label: '拉迪奥 Radio Gol · 激情解说（男）', gender: 'male', groupLabel: '多语种与国际' },
  // ── 方言特色 ──
  { id: 'Dylan', label: '北京 · 晓东 Dylan（男）', gender: 'male', groupLabel: '方言特色' },
  { id: 'Jada', label: '上海 · 阿珍 Jada（女）', gender: 'female', groupLabel: '方言特色' },
  { id: 'Rocky', label: '粤语 · 阿强 Rocky（男）', gender: 'male', groupLabel: '方言特色' },
  { id: 'Kiki', label: '粤语 · 阿清 Kiki（女）', gender: 'female', groupLabel: '方言特色' },
  { id: 'Sunny', label: '四川 · 晴儿 Sunny（女）', gender: 'female', groupLabel: '方言特色' },
  { id: 'Eric', label: '四川 · 程川 Eric（男）', gender: 'male', groupLabel: '方言特色' },
  { id: 'Li', label: '南京 · 老李 Li（男）', gender: 'male', groupLabel: '方言特色' },
  { id: 'Marcus', label: '陕西 · 秦川 Marcus（男）', gender: 'male', groupLabel: '方言特色' },
  { id: 'Roy', label: '闽南 · 阿杰 Roy（男）', gender: 'male', groupLabel: '方言特色' },
  { id: 'Peter', label: '天津 · 李彼得 Peter（男）', gender: 'male', groupLabel: '方言特色' },
]

export const MODEL_VOICES = {
  'qwen3-tts-flash': QWEN3_TTS_VOICES,
  'qwen3-tts-flash-realtime': QWEN3_TTS_VOICES,
  'cosyvoice-v3-plus': COSYVOICE_V3_VOICES,
  'cosyvoice-v3-flash': [
    ...COSYVOICE_V3_VOICES,
    { id: 'longhuhu_v3', label: '龙呼呼' },
    { id: 'longxiaochun_v3', label: '龙小淳' },
    { id: 'longxiaoxia_v3', label: '龙小夏' },
    { id: 'longlaotie_v3', label: '龙老铁' },
    { id: 'longshuo_v3', label: '龙硕' },
    { id: 'longshu_v3', label: '龙书' },
  ],
  "qwen-audio-3.0-tts-plus": [
    { id: "longanlingxin", label: "龙安灵心（女）", gender: "female" },
    { id: "longanlufeng", label: "龙安鲁风（男）", gender: "male" },
  ],
  "qwen-audio-3.0-tts-flash": [
    { id: "longanfengyue", label: "龙安风悦（女）", gender: "female" },
    { id: "longanyuanfei", label: "龙安元妃（女）", gender: "female" },
    { id: "longanlingxi", label: "龙安灵希（女）", gender: "female" },
    { id: "longanxiaoxin", label: "龙安小昕（女）", gender: "female" },
    { id: "longanhuan_v3.6", label: "龙安欢（女）", gender: "female" },
    { id: "longjielidou_v3.6", label: "龙杰力豆（男）", gender: "male" },
    { id: "longpaopao_v3.6", label: "龙泡泡（女）", gender: "female" },
    { id: "longhuohuo_v3.6", label: "龙火火（男）", gender: "male" },
    { id: "longchuanshu_v3.6", label: "龙川叔（男）", gender: "male" },
    { id: "loongmary", label: "loongmary（女）", gender: "female" },
    { id: "loongeva_v3.6", label: "loongeva（女）", gender: "female" },
    { id: "loongjohn", label: "loongJohn（男）", gender: "male" },
  ],
  "qwen-audio-3.1-tts-plus": [
    { id: "longanlingxin_v3.1", label: "龙安灵心_v3.1（女）", gender: "female" },
    { id: "xunanchuan_v3.1", label: "许南川（男）", gender: "male" },
    { id: "longanhuan_v3.1", label: "龙安欢_v3.1（女）", gender: "female" },
    { id: "longanfengyue_v3.1", label: "龙安风悦_v3.1（女）", gender: "female" },
  ],
  "qwen-audio-3.1-tts-flash": [
    { id: "longanhuan_v3.1", label: "龙安欢_v3.1（女）", gender: "female" },
    { id: "longanlingxin_v3.1", label: "龙安灵心_v3.1（女）", gender: "female" },
    { id: "longanfengyue_v3.1", label: "龙安风悦_v3.1（女）", gender: "female" },
    { id: "xunanchuan_v3.1", label: "许南川（男）", gender: "male" },
    { id: "yuxiaoyun_v3.1", label: "于小云（女）", gender: "female" },
    { id: "qiaoxiaojiao_v3.1", label: "乔小娇（女）", gender: "female" },
    { id: "xiaxiaochen_v3.1", label: "夏小晨（女）", gender: "female" },
    { id: "anmingyuan_v3.1", label: "安明远（男）", gender: "male" },
    { id: "wenhuaiqing_v3.1", label: "温怀清（女）", gender: "female" },
    { id: "anxiaolan_v3.1", label: "安小岚（女）", gender: "female" },
    { id: "xieshurou_v3.1", label: "谢舒柔（女）", gender: "female" },
    { id: "baiqinglan_v3.1", label: "白清岚（女）", gender: "female" },
    { id: "xuyuyuan_v3.1", label: "许玉远（女）", gender: "female" },
    { id: "anruorou_v3.1", label: "安若柔（女）", gender: "female" },
    { id: "wenhuaizhi_v3.1", label: "闻怀之（女）", gender: "female" },
    { id: "xiaoxingzhi_v3.1", label: "萧行之（女）", gender: "female" },
    { id: "guyunshu_v3.1", label: "顾云舒（女）", gender: "female" },
    { id: "huozhuoshi_v3.1", label: "霍拙石（男）", gender: "male" },
    { id: "yeqinghe_v3.1", label: "叶清禾（女）", gender: "female" },
    { id: "yunhuanhuan_v3.1", label: "云欢欢（女）", gender: "female" },
    { id: "xuxiaoqiao_v3.1", label: "徐小俏（女）", gender: "female" },
    { id: "baianran_v3.1", label: "白安然（女）", gender: "female" },
    { id: "xuyanchu_v3.1", label: "许言初（女）", gender: "female" },
    { id: "yezhiqing_v3.1", label: "叶知晴（女）", gender: "female" },
    { id: "andi_v3.1", label: "安迪（男）", gender: "male" },
    { id: "anyuqing_v3.1", label: "安语晴（女）", gender: "female" },
    { id: "linxiaoling_v3.1", label: "林小灵（女）", gender: "female" },
    { id: "longfeifei_v3.1", label: "龙菲菲_v3.1（女）", gender: "female" },
    { id: "longjing_v3.1", label: "龙婧_v3.1（女）", gender: "female" },
    { id: "longqiang_v3.1", label: "龙嫱_v3.1（女）", gender: "female" },
    { id: "longyan_v3.1", label: "龙颜_v3.1（女）", gender: "female" },
    { id: "longxiaobai_v3.1", label: "龙小白_v3.1（女）", gender: "female" },
    { id: "longyue_v3.1", label: "龙悦_v3.1（女）", gender: "female" },
    { id: "longcheng_v3.1", label: "龙橙_v3.1（男）", gender: "male" },
    { id: "longlaotie_v3.1", label: "龙老铁_v3.1（男）", gender: "male" },
    { id: "longshao_v3.1", label: "龙邵_v3.1（男）", gender: "male" },
    { id: "longshu_v3.1", label: "龙书_v3.1（男）", gender: "male" },
    { id: "longze_v3.1", label: "龙泽_v3.1（男）", gender: "male" },
    { id: "longhao_v3.1", label: "龙浩_v3.1（男）", gender: "male" },
    { id: "longjin_v3.1", label: "龙津_v3.1（男）", gender: "male" },
    { id: "longnan_v3.1", label: "龙楠_v3.1（男）", gender: "male" },
    { id: "longshuo_v3.1", label: "龙硕_v3.1（男）", gender: "male" },
    { id: "longtian_v3.1", label: "龙天_v3.1（男）", gender: "male" },
    { id: "longxiaocheng_v3.1", label: "龙小诚_v3.1（男）", gender: "male" },
    { id: "longke_v3.1", label: "龙可_v3.1" },
    { id: "loongbella_v3.1", label: "Bella_v3.1（女）", gender: "female" },
    { id: "Emily_v3.1", label: "Emily（女）", gender: "female" },
    { id: "Luna_v3.1", label: "Luna（女）", gender: "female" },
    { id: "Eric_v3.1", label: "Eric（男）", gender: "male" },
    { id: "Luca_v3.1", label: "Luca（男）", gender: "male" },
    { id: "Abby_v3.1", label: "Abby（女）", gender: "female" },
    { id: "Annie_v3.1", label: "Annie（女）", gender: "female" },
    { id: "Ava_v3.1", label: "Ava（女）", gender: "female" },
    { id: "Beth_v3.1", label: "Beth（女）", gender: "female" },
    { id: "Betty_v3.1", label: "Betty（女）", gender: "female" },
    { id: "Cally_v3.1", label: "Cally（女）", gender: "female" },
    { id: "Cindy_v3.1", label: "Cindy（女）", gender: "female" },
    { id: "Donna_v3.1", label: "Donna（女）", gender: "female" },
    { id: "Andy_v3.1", label: "Andy（男）", gender: "male" },
    { id: "Brian_v3.1", label: "Brian（男）", gender: "male" },
    { id: "David_v3.1", label: "David（男）", gender: "male" },
    { id: "longanyuanfei_v3.1", label: "龙安元妃_v3.1（女）", gender: "female" },
    { id: "longjielidou_v3.1", label: "龙杰力豆_v3.1（男）", gender: "male" },
    { id: "longanlingxi_v3.1", label: "龙安灵希_v3.1（女）", gender: "female" },
    { id: "longhuohuo_v3.1", label: "龙火火_v3.1（男）", gender: "male" },
    { id: "longyingtao_v3.1", label: "龙应桃_v3.1（女）", gender: "female" },
    { id: "longanya_v3.1", label: "龙安雅_v3.1（女）", gender: "female" },
    { id: "longwan_v3.1", label: "龙婉_v3.1（女）", gender: "female" },
    { id: "longxing_v3.1", label: "龙星_v3.1（女）", gender: "female" },
    { id: "longhua_v3.1", label: "龙华_v3.1（女）", gender: "female" },
    { id: "longhan_v3.1", label: "龙寒_v3.1（男）", gender: "male" },
    { id: "longanzhi_v3.1", label: "龙安智_v3.1（男）", gender: "male" },
    { id: "longzhe_v3.1", label: "龙哲_v3.1（男）", gender: "male" },
    { id: "longanyang_v3.1", label: "龙安洋_v3.1（男）", gender: "male" },
    { id: "libai_v3.1", label: "李白_v3.1（男）", gender: "male" },
    { id: "longling_v3.1", label: "龙铃_v3.1（女）", gender: "female" },
    { id: "longniuniu_v3.1", label: "龙牛牛_v3.1（男）", gender: "male" },
    { id: "longshanshan_v3.1", label: "龙闪闪_v3.1（男）", gender: "male" },
    { id: "longpaopao_v3.1", label: "龙泡泡_v3.1（女）", gender: "female" },
    { id: "loongstella_v3.1", label: "loongstella_v3.1（女）", gender: "female" },
    { id: "longyuan_v3.1", label: "龙媛_v3.1（女）", gender: "female" },
    { id: "longmiao_v3.1", label: "龙妙_v3.1（女）", gender: "female" },
    { id: "longsanshu_v3.1", label: "龙三叔_v3.1（男）", gender: "male" },
    { id: "longanli_v3.1", label: "龙安莉_v3.1（女）", gender: "female" },
    { id: "longanwen_v3.1", label: "龙安温_v3.1（女）", gender: "female" },
    { id: "longanlang_v3.1", label: "龙安朗_v3.1（男）", gender: "male" },
    { id: "longxiaoxia_v3.1", label: "龙小夏_v3.1（女）", gender: "female" },
    { id: "longanchong_v3.1", label: "龙安冲_v3.1（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-zora_bg", label: "Zora（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-linde_nl", label: "Linde（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-hajnal_hu", label: "Hajnal（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-senin_ro", label: "Senin（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-birk_da", label: "Birk（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-lipa_hr", label: "Lipa（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-avgi_el", label: "Avgi（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-jitrenka_cs", label: "Jitrenka（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-solglimt_nn", label: "Solglimt（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-glimma_sv", label: "Glimma（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-svar_hi", label: "Svar（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-iskra_sk", label: "Iskra（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-aava_fi", label: "Aava（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-sahar_ur", label: "Sahar（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-jasna_sr", label: "Jasna（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-brisa_es_mx", label: "Brisa（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-ausra_lt", label: "Ausra（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-rasa_lv", label: "Rasa（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-deniz_tr", label: "Deniz（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-ava_fa", label: "Ava（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-or_he", label: "Or（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-ayalguu_mn", label: "Ayalguu（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-zarja_sl", label: "Zarja（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-ishiq_az", label: "Ishiq（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-zorza_pl", label: "Zorza（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-alba_ca", label: "Alba（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-romduol_km", label: "Romduol（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-aurora_pt_br", label: "Aurora（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-dao_lo", label: "Dao（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-tsiskari_ka", label: "Tsiskari（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-lente_af", label: "Lente（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-kiran_ne", label: "Kiran（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-zorka_be", label: "Zorka（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-nilaav_ml", label: "Nilaav（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-staer_lb", label: "Staer（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-drita_sq", label: "Drita（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-nila_ta", label: "Nila（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-aruna_si", label: "Aruna（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-vennela_te", label: "Vennela（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-sade_et", label: "Sade（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-bituon_ceb", label: "Bituon（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-vedrina_bs", label: "Vedrina（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-layaung_my", label: "LaYaung（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-luys_hy", label: "Luys（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-lumen_la", label: "Lumen（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-birta_is", label: "Birta（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-zerniq_mt", label: "Zerniq（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-nuru_sw", label: "Nuru（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-arai_kk", label: "Arai（男）", gender: "male" },
    { id: "qwen-audio-3.1-tts-flash-zetwal_crs", label: "Zetwal（女）", gender: "female" },
    { id: "qwen-audio-3.1-tts-flash-zoria_uk", label: "Zoria（男）", gender: "male" },
  ],
}

/**
 * 按**服务商**给的音色（这些家的音色是 provider 级、跨模型通用的）。
 * 只放拿得准的；拿不准的家（mimo/minimax）留空 → 回落文本输入，不臆造 id。
 */
export const PROVIDER_VOICES = {
  openai: [
    { id: 'alloy', label: 'alloy' },
    { id: 'echo', label: 'echo' },
    { id: 'fable', label: 'fable' },
    { id: 'onyx', label: 'onyx' },
    { id: 'nova', label: 'nova' },
    { id: 'shimmer', label: 'shimmer' },
  ],
  // MiMo 的预置音色（仅 mimo-v2.5-tts；voicedesign 不传 voice、voiceclone 传参考音频）。
  // 音色 id 就是中文字符串本身，别翻译。
  mimo: [
    { id: 'mimo_default', label: '默认（冰糖 / Mia）' },
    { id: '冰糖', label: '冰糖（女 · 清爽）' },
    { id: '茉莉', label: '茉莉（女 · 轻柔）' },
    { id: '苏打', label: '苏打（男 · 年轻）' },
    { id: '白桦', label: '白桦（男 · 沉稳）' },
    { id: 'Mia', label: 'Mia（女 · 英文）' },
    { id: 'Chloe', label: 'Chloe（女 · 英文慢）' },
    { id: 'Milo', label: 'Milo（男 · 英文慢）' },
    { id: 'Dean', label: 'Dean（男 · 英文）' },
  ],
  // MiniMax 职场面试官精选 + 经典中文音色（跨代兼容 Speech 2.8 / 2.6 / 02）。
  minimax: [
    { id: 'male-qn-jingying', label: '精英青年 · 干练技术面试官（男 · 默认推荐）', gender: 'male', groupLabel: '推荐面试官音色' },
    { id: 'female-chengshu', label: '成熟知性 · 资深女主管（女 · 推荐）', gender: 'female', groupLabel: '推荐面试官音色' },
    { id: 'Chinese (Mandarin)_Reliable_Executive', label: '沉稳高管 · 终面总监（男）', gender: 'male', groupLabel: '推荐面试官音色' },
    { id: 'Chinese (Mandarin)_Gentleman', label: '温润男声 · 引导型面试官（男）', gender: 'male', groupLabel: '推荐面试官音色' },
    { id: 'Chinese (Mandarin)_News_Anchor', label: '端庄女声 · 标准 HR 面试官（女）', gender: 'female', groupLabel: '推荐面试官音色' },
    { id: 'Chinese (Mandarin)_Warm_Bestie', label: '亲和女声 · 轻松陪练（女）', gender: 'female', groupLabel: '推荐面试官音色' },
    { id: 'female-yujie', label: '御姐 · 高压深挖面（女）', gender: 'female', groupLabel: '推荐面试官音色' },
    { id: 'English_Trustworthy_Man', label: 'Trustworthy Man · 英文沉稳男面试官', gender: 'male', groupLabel: '推荐面试官音色' },
    { id: 'English_Graceful_Lady', label: 'Graceful Lady · 英文知性女面试官', gender: 'female', groupLabel: '推荐面试官音色' },
    { id: 'female-tianmei', label: '甜美女性（女）', gender: 'female', groupLabel: '更多经典音色' },
    { id: 'female-shaonv', label: '少女（女）', gender: 'female', groupLabel: '更多经典音色' },
    { id: 'male-qn-qingse', label: '青涩青年（男）', gender: 'male', groupLabel: '更多经典音色' },
    { id: 'male-qn-daxuesheng', label: '青年大学生（男）', gender: 'male', groupLabel: '更多经典音色' },
    { id: 'male-qn-badao', label: '霸道青年（男）', gender: 'male', groupLabel: '更多经典音色' },
  ],
  // Edge 免费神经音色精选（免密钥即可试听与面试）。
  edge: [
    { id: 'zh-CN-XiaoxiaoNeural', label: '晓晓 · 温暖自然（女 · 默认）', gender: 'female', groupLabel: '中文神经音色' },
    { id: 'zh-CN-YunjianNeural', label: '云健 · 沉稳资深（男 · 推荐）', gender: 'male', groupLabel: '中文神经音色' },
    { id: 'zh-CN-YunxiNeural', label: '云希 · 清朗阳光（男）', gender: 'male', groupLabel: '中文神经音色' },
    { id: 'zh-CN-XiaoyiNeural', label: '晓伊 · 轻快亲和（女）', gender: 'female', groupLabel: '中文神经音色' },
    { id: 'zh-CN-YunyangNeural', label: '云扬 · 专业播报（男）', gender: 'male', groupLabel: '中文神经音色' },
    { id: 'en-US-JennyNeural', label: 'Jenny · 英文自然女声', gender: 'female', groupLabel: '英文神经音色' },
    { id: 'en-US-GuyNeural', label: 'Guy · 英文沉稳男声', gender: 'male', groupLabel: '英文神经音色' },
  ],
}

/**
 * 查当前模型/服务商支持的音色。
 *
 * 优先按模型 id 精确匹配（DashScope 必须按模型）；模型不在表里时退到服务商级；
 * 都没有 → `known:false`，界面回落文本输入（自定义音色 / 音色克隆的出路）。
 *
 * @param {string} model
 * @param {string} provider
 * @returns {{known: boolean, scope: 'model'|'provider'|'none', voices: Array<{id: string, label: string}>}}
 */
export function voicesFor(model, provider) {
  const m = String(model ?? '').trim()
  if (m !== '' && Array.isArray(MODEL_VOICES[m]) && MODEL_VOICES[m].length > 0) {
    return { known: true, scope: 'model', voices: MODEL_VOICES[m] }
  }
  const p = String(provider ?? '').trim()
  if (p !== '' && Array.isArray(PROVIDER_VOICES[p]) && PROVIDER_VOICES[p].length > 0) {
    return { known: true, scope: 'provider', voices: PROVIDER_VOICES[p] }
  }
  return { known: false, scope: 'none', voices: [] }
}

/**
 * 某模型的默认音色（列表第一个）。voice 留空时用它兜底，
 * 保证「换模型后默认音色仍然合法」，而不是拿上一个模型的音色去撞 411。
 *
 * @param {string} model
 * @returns {string}
 */
export function defaultVoiceForModel(model) {
  const m = String(model ?? '').trim()
  const list = MODEL_VOICES[m]
  return Array.isArray(list) && list.length > 0 ? list[0].id : ''
}

/** Use the model's default when a saved or requested voice belongs to another model. */
export function resolveModelVoice(model, requestedVoice) {
  const voice = String(requestedVoice ?? '').trim()
  const { known, voices } = voicesFor(model)
  if (!known || voices.some(item => item.id === voice)) return voice
  return voices[0].id
}

/** 给面板的整张表（随设置快照下发，前端不硬编码）。 */
export function voiceTable() {
  return { models: MODEL_VOICES, providers: PROVIDER_VOICES }
}
