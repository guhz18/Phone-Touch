# PhoneTouch

用手指在 Android 屏幕上划过一块虚拟材质。手指走到哪里，就读取那里的表面高度，生成随时间变化的振动信号。

[下载免安装单文件](https://github.com/guhz18/Phone-Touch/raw/refs/heads/main/dist/PhoneTouch.html) ・ [下载可选 Android APK](https://github.com/guhz18/Phone-Touch/raw/refs/heads/main/dist/PhoneTouch.apk) ・ [下载等距条纹测试图](https://github.com/guhz18/Phone-Touch/raw/refs/heads/main/docs/20-stripes.png)

<img src="docs/phone.webp" alt="PhoneTouch 主界面和八种材质" width="295"> <img src="docs/trace.webp" alt="滑动时的触点和目标振幅波形" width="295">

**非商业使用免费。商业使用须事先取得作者书面授权。** [查看许可协议](LICENSE) · [支持作者与商业合作](#支持作者与商业合作)

## 开始体验

1. 用 Android Chrome 打开下载的 [PhoneTouch.html](dist/PhoneTouch.html)。若文件管理器只能预览源码，可以用下方的局域网扫码方式。页面包含所有素材，无需账号或联网加载。
2. 轻触大图激活浏览器振动，再在图上滑动。点击右上角的问号可以测试振动和查看当前反馈模式。若没有振感，检查系统振动、静音和勿扰设置。
3. 试试玄武岩的粗糙、冰玻璃的光滑、琥珀胶的黏腻，再顺着和横穿灯芯绒滑动。另有碳纤维、水波纹、胡桃木和硅胶点阵。触感是对表面起伏的振动模拟，屏幕实际摩擦力不会改变。
4. 滑块控制总强度，设为 100% 时直接使用高度图原值。大图右上角可放大触摸区。停止移动后不再产生新振动包，抬手、滑出或切到后台会取消振动。

如果想从电脑扫码打开，手机和电脑需在同一个可信局域网。在安装了 Python 3 的电脑上运行 `python -m pip install qrcode`，然后双击 [手机扫码体验.cmd](手机扫码体验.cmd) 或执行 `python share.py`。扫码后用 Android Chrome 打开。没有 qrcode 时可输入终端显示的地址。电脑只提供本次随机地址下的 HTML，页面载入后即可按 Ctrl+C 关闭服务。网络隔离或防火墙可能阻止访问，此时可直接传输单文件。

## 两种反馈方式

| 版本 | 振动输出 | 使用条件 |
|---|---|---|
| 免安装 HTML | 按目标振幅将连续信号转成疏密变化的开关脉冲 | 支持 [Vibration API](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate) 的 Android 浏览器。桌面仅预览 |
| 可选 APK | 支持调幅时输出 0–255 级振幅序列，其他振动马达自动使用脉冲模拟 | 安装到 Android 8.0 及以上设备，使用近期 Android System WebView。仅声明振动权限 |

[Android 原生接口](https://developer.android.com/reference/android/os/VibrationEffect#createWaveform(long%5B%5D,%20int%5B%5D,%20int))把振幅序列分成短波形提交。浏览器仅能指定开关时间。系统调度、马达响应和手机设置会影响实际手感，界面无法测量马达的机械输出。

## 信号是怎样生成的

设手指路径为 $r(t)=(x(t),y(t))$，纹理的归一化高度场为 $u$，滑块增益为 $g$。滑动时目标振幅为

$$A(t)=g\,u(r(t)),\quad 0\le g,u\le 1.$$

- [信号引擎](src/haptics.js)按事件时间戳连接相邻触点。对轨迹每 5 ms 重采样一次，在对应的 320 × 320 高度图上双线性取值。坐标和显示图片共用居中裁剪规则。5 ms 是计算步长，实际触屏事件率和马达带宽取决于设备。
- 视觉材质与对应的高度图由[同一表面模型](tools/materials.py)生成。每种材质的起伏范围直接写进高度图。所有材质共用同一采样公式，振幅中没有斜率或速度加权，也没有为各材质单独指定振动节拍。
- 若平行条纹的间距为 $\lambda$，垂直于条纹的速度分量为 $v_\perp$，则振幅起伏频率为 $f=|v_\perp|/\lambda$。横向速度翻倍，起伏频率翻倍，经过同一点时的振幅不变。平行滑动时振幅可以保持常数，对应 0 Hz 的起伏。
- 大图右下角平时显示中线剖面，滑动时显示最近一秒的目标振幅和周期估计。无明显周期时显示「—」。Hz 表示触摸轨迹产生的**振幅包络频率**，手机马达本身的载波频率由硬件决定。
- 原生调幅输出为 $\mathrm{round}(255A)$。浏览器和开关式马达以 10 ms 为一格，使用带误差累积的脉冲密度调制逼近目标振幅。短包之间可能受系统调度影响。

## 自定义与验证

点击「导入」选择不超过 12 MB 的 PNG、JPEG 或 WebP。系统居中裁剪为正方形，亮处高、暗处低。普通照片按明度解释，光照和反光也会进入高度图。自定义图片只在本机内存中保留一张，刷新即清除。

可以导入 [20 周期正弦条纹](docs/20-stripes.png) 复现定量测试。以下速度以原图全宽为单位，结果来自合成轨迹的信号测试。

| 手指速度 | 理论起伏频率 | 软件估计 |
|---|---:|---:|
| 横向每秒 1/4 幅 | 5 Hz | 4.999 Hz |
| 横向每秒 1/2 幅 | 10 Hz | 9.998 Hz |
| 纵向每秒 1/2 幅 | 0 Hz | 0 Hz |

## 支持作者与商业合作

喜欢 PhoneTouch，欢迎用微信扫码自愿打赏。想加作者好友、聊产品集成或洽谈商业授权，可以在付款备注里留下 **微信号和来意**，方便作者联系你。

- 想加好友交流，可以备注 `加好友 · 微信号 · 触觉反馈`。
- 想谈商业合作，可以备注 `商用 · 微信号 · 产品用途`。

<a href="docs/wechat-pay.png"><img src="docs/wechat-pay.png" alt="微信打赏收款码，点击查看原图" width="390"></a>

也可以通过 [GitHub Issues](https://github.com/guhz18/Phone-Touch/issues/new) 留下合作意向，无需打赏。公开留言请勿填写私人联系方式或保密信息。

### 非商业使用许可

按 [PhoneTouch 非商业使用许可协议](LICENSE)，个人和组织可出于非商业目的免费使用、研究、修改和分享本项目。分发时请保留署名、来源和完整许可，修改版还需说明改动。

**未经作者 [guhz18](https://github.com/guhz18) 事先明确书面授权，不得将本项目或其修改版本用于商业目的。** 这包括商业产品集成、付费分发、有偿定制及广告变现。打赏和添加好友均不构成商业授权。

## 构建与测试

- `python build.py` 使用 Python 标准库将源文件和已有素材打包到 `dist/PhoneTouch.html`。
- `node tests/signal.cjs` 检验振幅、路径插值、频率、裁剪对齐与脉冲密度。
- `npm install --no-save --no-package-lock playwright` 后运行 `node tests/ui.cjs`。需要本机 Chrome。测试通过模拟接口记录振动请求，覆盖触摸、导入、静音、停振和不同屏幕尺寸。
- 若要重绘全部材质，安装 NumPy、SciPy 和 Pillow，运行 `python tools/materials.py`，再运行 `python build.py`。
- Windows 构建 APK 需要 JDK 17 或以上、Android SDK Platform 34 和 Build Tools 34.0.0。配置 `ANDROID_HOME` 和 `JAVA_HOME` 后运行 `.\android\build.ps1`，也可传入 `-Sdk` 和 `-Jdk`。初次构建在本机 `.work/native` 下生成签名密钥，请妥善保留并勿提交。

当前测试覆盖计算逻辑、Chrome 模拟触摸、局域网页面与 APK 签名。实际马达响应和手感尚待 Android 真机验证。
