# Gemma Chat - Advanced AI Desktop Architecture

![Application Screenshot](screenshot.png)

<details>
<summary>한국어 설명 보기 (여기를 클릭하여 모든 상세 내용을 확인하세요)</summary>

## 개요
**Gemma Chat**은 개인정보 보호를 중시하는 사용자를 위해 설계된 전문가급 AI 데스크톱 챗봇입니다. **Electron**, **React**, 그리고 **Transformers.js**를 결합하여, 클라우드 기반 AI와 유사한 사용자 경험을 제공하면서도 모든 인공지능 추론은 사용자의 컴퓨터 내에서 100% 로컬로 수행됩니다.

### ⚛️ Electron이란 무엇인가요?
[Electron](https://www.electronjs.org/)은 웹 기술(HTML, CSS, JavaScript)을 사용하여 크로스 플랫폼 데스크톱 애플리케이션을 빌드할 수 있게 해주는 프레임워크입니다. UI를 위한 Chromium 인스턴스와 시스템 접근을 위한 Node.js 인스턴스를 동시에 실행합니다. 본 프로젝트는 AI 구동의 안정성을 위해 여기에 별도의 **워커 프로세스(Worker Process)** 계층을 추가했습니다.

## 🧠 ONNX 이해하기
**ONNX (Open Neural Network Exchange)**는 AI 모델을 위한 오픈 소스 포맷으로, PyTorch나 TensorFlow와 같은 서로 다른 프레임워크 간의 상호 운용성을 제공합니다.
- **프레임워크 독립성**: 복잡한 Python 환경 없이도 PyTorch로 학습된 모델을 자바스크립트/Node.js 환경에서 즉시 실행할 수 있습니다.
- **최적화된 성능**: 다양한 하드웨어(CPU, GPU 등)에서 실행 효율을 극대화하도록 튜닝된 **ONNX Runtime**을 사용합니다.
- **양자화(Quantization) 지원**: `q4`(4비트 양자화) 포맷을 사용하여 모델의 정확도는 유지하면서 메모리 사용량과 모델 크기를 획기적으로 줄여 일반 사용자용 하드웨어에서도 원활한 추론이 가능하게 합니다.

## 🏗 시스템 아키텍처
본 애플리케이션은 성능 안정성과 응답성을 보장하기 위해 정교한 다중 프로세스 아키텍처를 채택하고 있습니다:

```text
[ React UI ] <---(IPC)---> [ Electron Main ] <---(Fork)---> [ System Node Worker ]
 (Renderer)                 (Orchestrator)                   (AI Engine/ONNX)
```

1. **Renderer 프로세스 (React)**: 채팅 상태를 관리하고 마크다운을 렌더링합니다. 보안을 위해 Node.js 환경으로부터 격리되어 있습니다.
2. **Preload 스크립트**: 게이트키퍼 역할을 합니다. 프론트엔드 UI와 백엔드 사이에서 `loadModel`이나 `generate`와 같이 허가된 안전한 동작만 전달합니다.
3. **Main 프로세스 (Electron)**: 애플리케이션 창과 생명주기를 관리하며, 배경에서 돌아가는 AI 워커의 상태를 감시합니다.
4. **Worker 프로세스 (순수 Node.js)**: 
   - **왜 분리했나요?** Electron 내부의 Node.js 런타임은 가끔 ONNX와 같은 저수준 네이티브 모듈과 충돌하여 앱이 꺼지는(`SIGTRAP`) 현상이 발생합니다.
   - **해결책**: 이 프로세스를 시스템의 글로벌 `node` 바이너리로 실행(`execPath: 'node'`)하여, CLI 도구와 동일한 안정적인 환경을 제공합니다.

## 🛠 프로젝트 구성 (중요 파일)
- **`main.js`**: 윈도우 관리 및 프로세스 조율을 담당합니다. 구식 Electron 경고를 차단하는 로직이 포함되어 있습니다.
- **`model-worker.cjs`**: 전용 AI 엔진실입니다. 모델 검증, 파일 무결성 체크, 텍스트 생성을 처리합니다.
- **`src/App.js`**: UI의 심장부입니다. 최근 20개의 대화 히스토리 관리와 마크다운 렌더링을 수행합니다.
- **`models/`**: AI 가중치가 저장되는 로컬 저장소입니다. 워커에 의해 자동으로 관리됩니다.
- **`vite.config.js`**: `.js` 파일 내 JSX 지원 및 Electron 에셋 처리를 위한 커스텀 빌드 설정입니다.

## 🚀 운영 워크플로우

### 1. 지능형 모델 로드 및 검증
앱이 시작될 때 단순히 폴더 존재 여부만 확인하지 않고 **무결성 감사(Integrity Audit)**를 수행합니다:
- 필수 파일(`config.json`, `tokenizer.json`, ONNX 가중치 등)을 체크합니다.
- 파일 크기가 0바이트이거나 누락된 경우, 자동으로 기존 폴더를 삭제하고 Hugging Face에서 모델을 다시 내려받습니다.

### 2. 고품질 텍스트 생성
로컬 LLM에서 흔히 발생하는 "텍스트 루핑(무한 반복)" 현상을 방지하기 위해 다음을 적용합니다:
- **반복 패널티 (1.2)**: 이미 등장한 단어에 패널티를 주어 반복을 차단합니다.
- **샘플링 (Temperature 0.7)**: 답변에 자연스러운 변화를 줍니다.
- **채팅 템플릿**: 대화 히스토리를 Gemma-3 모델이 요구하는 특수 토큰 형식으로 자동 변환합니다.

### 3. 안정성 및 자가 치유
- **좀비 프로세스 방지**: 워커는 2초마다 부모(Main)의 PID를 확인합니다. 메인 앱이 비정상 종료(강제 종료)되면 워커도 즉시 스스로 종료합니다.
- **메모리 관리**: 매번 새로운 "로드" 요청 시 워커를 파괴하고 새로 생성하여 메모리 누수 없는 깨끗한 환경을 유지합니다.

## 📦 개발 및 빌드

### 설치
```bash
npm install
```

### 빌드 (프로덕션 에셋 생성)
실행 전 반드시 React 코드를 고성능 JS/CSS로 컴파일해야 합니다:
```bash
npm run build
```

### 플랫폼별 패키징
각 OS에 맞는 실행 파일(.app, .exe)을 생성하려면 다음 명령어를 사용합니다:

- ** macOS 빌드**:
  ```bash
  npx electron-builder --mac
  ```
- **⊞ Windows 빌드**:
  ```bash
  npx electron-builder --win
  ```
- **🐧 Linux 빌드**:
  ```bash
  npx electron-builder --linux
  ```

### 실행
```bash
npm start
```

## 📜 주요 구현 디테일
- **자동 로그 차단**: 프로덕션 환경을 위해 모든 디버그 로그와 콘솔 출력을 제거했습니다.
- **성능**: 11억 개의 파라미터를 가진 모델을 일반 하드웨어에서도 효율적으로 돌리기 위해 `q4` 양자화를 사용합니다.

</details>

---

## Overview
**Gemma Chat** is a production-grade desktop chatbot designed for privacy-conscious users. By leveraging **Electron**, **React**, and **Transformers.js**, it provides a seamless user experience entirely on-device.

### ⚛️ What is Electron?
[Electron](https://www.electronjs.org/) is a framework that allows for the development of native desktop applications using web technologies. It runs a Chromium instance for the UI and a Node.js instance for system access.

## 🧠 Understanding ONNX
**ONNX (Open Neural Network Exchange)** is an open-source format for AI models, allowing interoperability between different frameworks.
- **Why do we use it?**: It enables running models trained in PyTorch directly in a JavaScript/Node.js environment without needing a complex Python setup. It utilizes the **ONNX Runtime** for optimized hardware acceleration and supports **Quantization (q4)**, which reduces the model size significantly for local use.

## 🏗 System Architecture
The application employs a sophisticated multi-process architecture to ensure stability and responsiveness:

```text
[ React UI ] <---(IPC)---> [ Electron Main ] <---(Fork)---> [ System Node Worker ]
 (Renderer)                 (Orchestrator)                   (AI Engine/ONNX)
```

1. **Renderer Process (React)**: Handles the state of the chat and renders Markdown. Isolated from Node.js for maximum security.
2. **Preload Script**: A secure bridge that exposes specific backend APIs to the React frontend.
3. **Main Process (Electron)**: Manages the application window and lifecycle.
4. **Worker Process (Pure Node.js)**: Runs on the system's global `node` binary to avoid native module conflicts (like `SIGTRAP` crashes) found within the Electron runtime.

## 🛠 Project Composition
- **`main.js`**: The window manager and process orchestrator. Includes logic to suppress deprecated Electron warnings.
- **`model-worker.cjs`**: The dedicated AI engine. Handles model validation, file integrity checks, and text generation.
- **`src/App.js`**: The heart of the UI. Manages 20-message conversation history and Markdown rendering.
- **`models/`**: Local storage for AI weights. Automatically managed by the worker.
- **`vite.config.js`**: Custom build configuration to support JSX within standard `.js` files and handle Electron assets.

## 🚀 Operational Workflow

### 1. Intelligent Model Loading & Validation
When the app starts, it performs an **Integrity Audit** on the `models/` directory:
- Checks for essential files: `config.json`, `tokenizer.json`, and the ONNX weights.
- If a file is 0 bytes or missing, it triggers a clean-wipe and re-downloads the model from Hugging Face automatically.

### 2. High-Quality Text Generation
To prevent common local LLM issues, the worker applies:
- **Repetition Penalty (1.2)**: Penalizes words that have already appeared to prevent looping.
- **Sampling (Temperature 0.7)**: Introduces natural variance in responses.
- **Chat Templates**: Automatically formats conversation history into Gemma-specific tokens.

### 3. Stability & Self-Healing
- **Zombie Process Protection**: The worker checks its parent PID every 2 seconds. If the main app is force-killed, the worker terminates itself.
- **Memory Management**: The worker is destroyed and recreated on each fresh "Load" request.

## 📦 Development & Build

### Installation
```bash
npm install
```

### Build (Production Assets)
```bash
npm run build
```

### Platform-Specific Packaging
To generate executable files (.app, .exe, etc.) for different operating systems:

- ** Build for macOS**:
  ```bash
  npx electron-builder --mac
  ```
- **⊞ Build for Windows**:
  ```bash
  npx electron-builder --win
  ```
- **🐧 Build for Linux**:
  ```bash
  npx electron-builder --linux
  ```

### Execution
```bash
npm start
```

## 📜 Key Implementation Details
- **Silent Mode**: All debug logs and console outputs are removed for the production-ready build.
- **Performance**: Uses `q4` quantization to allow the 1.1 billion parameter model to run efficiently even on standard consumer hardware.