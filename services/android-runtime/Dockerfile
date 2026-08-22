FROM ubuntu:24.04

# Prevent interactive prompts during apt install
ENV DEBIAN_FRONTEND=noninteractive

# ── 1. System dependencies ─────────────────────────────────────────────────────
# All tools required for Android compilation, Gradle execution, and emulation
RUN apt-get update && apt-get install -y --no-install-recommends \
    openjdk-17-jdk \
    curl \
    wget \
    unzip \
    zip \
    git \
    qemu-kvm \
    cpu-checker \
    libpulse0 \
    libgl1 \
    libgl1-mesa-dev \
    libnss3 \
    libxcomposite1 \
    libxcursor1 \
    libxrandr2 \
    libxss1 \
    libxext6 \
    libxrender1 \
    libxfixes3 \
    libdbus-1-3 \
    libglib2.0-0 \
    libgtk-3-0 \
    libasound2t64 \
    python3 \
    && rm -rf /var/lib/apt/lists/*

# ── 2. Node.js 20 (LTS) ───────────────────────────────────────────────────────
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# ── 3. Gradle (8.7 - latest stable) ──────────────────────────────────────────
# Baked into image so AI-generated Android projects without gradlew can be bootstrapped
ENV GRADLE_VERSION=8.9
ENV GRADLE_HOME=/opt/gradle
RUN wget -q "https://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip" -O /tmp/gradle.zip \
    && unzip -q /tmp/gradle.zip -d /opt \
    && mv "/opt/gradle-${GRADLE_VERSION}" "${GRADLE_HOME}" \
    && ln -s "${GRADLE_HOME}/bin/gradle" /usr/local/bin/gradle \
    && rm /tmp/gradle.zip

# ── 4. Kotlin CLI tools ───────────────────────────────────────────────────────
ENV KOTLIN_VERSION=2.0.0
RUN wget -q "https://github.com/JetBrains/kotlin/releases/download/v${KOTLIN_VERSION}/kotlin-compiler-${KOTLIN_VERSION}.zip" -O /tmp/kotlin.zip \
    && unzip -q /tmp/kotlin.zip -d /opt \
    && ln -s /opt/kotlinc/bin/kotlinc /usr/local/bin/kotlinc \
    && rm /tmp/kotlin.zip

# ── 5. Environment Variables & Paths ───────────────────────────────────────────
ENV ANDROID_HOME=/opt/android-sdk
ENV ANDROID_SDK_ROOT=/opt/android-sdk
ENV JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
ENV GRADLE_CACHE_ROOT=/app/.gradle-cache
ENV GRADLE_USER_HOME=/app/.gradle-cache/bootstrap
ENV PATH="${JAVA_HOME}/bin:${GRADLE_HOME}/bin:${ANDROID_HOME}/cmdline-tools/latest/bin:${ANDROID_HOME}/platform-tools:${ANDROID_HOME}/emulator:/usr/local/bin:${PATH}"

# Verify image build dependencies
RUN java -version && gradle --version

# Ensure required directories exist
RUN mkdir -p "${ANDROID_HOME}" "${GRADLE_USER_HOME}" "${GRADLE_CACHE_ROOT}"

# ── 6. Node service ───────────────────────────────────────────────────────────
WORKDIR /app

COPY package.json tsconfig.json ./
RUN npm install

COPY src/ ./src/
RUN npm run build

COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 3001

ENTRYPOINT ["/entrypoint.sh"]
