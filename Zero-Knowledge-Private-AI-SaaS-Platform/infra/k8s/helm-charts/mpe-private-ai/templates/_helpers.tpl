{{/*
Expand the name of the chart.
*/}}
{{- define "mpe-private-ai.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
*/}}
{{- define "mpe-private-ai.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "mpe-private-ai.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "mpe-private-ai.labels" -}}
helm.sh/chart: {{ include "mpe-private-ai.chart" . }}
{{ include "mpe-private-ai.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- if .Values.commonLabels }}
{{- toYaml .Values.commonLabels }}
{{- end }}
{{- end }}

{{/*
Selector labels
*/}}
{{- define "mpe-private-ai.selectorLabels" -}}
app.kubernetes.io/name: {{ include "mpe-private-ai.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Create the name of the service account to use
*/}}
{{- define "mpe-private-ai.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "mpe-private-ai.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Create image pull policy
*/}}
{{- define "mpe-private-ai.imagePullPolicy" -}}
{{- $pullPolicy := .Values.image.pullPolicy -}}
{{- if eq .Values.component "enclave-runtime" }}
{{- $pullPolicy = "Always" -}}
{{- end }}
{{- printf "%s" $pullPolicy -}}
{{- end }}

{{/*
Generate certificates for mTLS
*/}}
{{- define "mpe-private-ai.tlsCertificates" -}}
{{- if eq .Values.component "enclave-runtime" }}
  tls:
    enabled: true
    serverCert: |
      {{- .Values.tls.serverCert | nindent 6 }}
    serverKey: |
      {{- .Values.tls.serverKey | nindent 6 }}
    caCert: |
      {{- .Values.tls.caCert | nindent 6 }}
{{- end }}
{{- end }}

{{/*
Validate required values
*/}}
{{- define "mpe-private-ai.validateValues" -}}
{{- if and (eq .Values.component "control-plane") (not .Values.env.DATABASE_URL) }}
{{- fail "DATABASE_URL is required for control-plane component" }}
{{- end }}
{{- if and (eq .Values.component "connector-agent") (not .Values.secrets.tenant-id) }}
{{- fail "tenant-id secret is required for connector-agent component" }}
{{- end }}
{{- if and (eq .Values.component "enclave-runtime") (not .Values.env.ENCLAVE_MODE) }}
{{- fail "ENCLAVE_MODE is required for enclave-runtime component" }}
{{- end }}
{{- end }}