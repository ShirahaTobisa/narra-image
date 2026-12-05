package worker

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestH3HTTPFailureDiagnostics(t *testing.T) {
	for _, test := range []struct {
		name, body string
		status     int
		want       []string
	}{
		{"rejected", `{"error":"bad_request","message":"参考图格式不支持 secret-channel-key https://h3.coolhs.com/api/v1/uploads/file?token=secret-media-token","input":"private-prompt","token":"private-token"}`, 400, []string{"HTTP 400", "bad_request", "参考图格式不支持"}},
		{"validation", `{"detail":[{"loc":["body","images",0],"msg":"Input should be a valid string","type":"string_type","input":"private-prompt","ctx":{"token":"private-token"}}]}`, 422, []string{"HTTP 422", "body.images.0", "Input should be a valid string", "string_type"}},
		{"unstructured", `<html>private-prompt secret-channel-key</html>`, 400, []string{"HTTP 400", "上游未返回可解析的错误说明"}},
		{"policy", `{"error":"bad_request","message":"safety system rejected"}`, 400, []string{"HTTP 400", "safety system rejected"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			dedicatedTestClient(t, func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/api/v1/jobs" || r.Method != http.MethodPost {
					t.Fatalf("unexpected request: %s %s", r.Method, r.URL.Path)
				}
				w.WriteHeader(test.status)
				fmt.Fprint(w, test.body)
			})
			job := GenerationJob{ID: "rejected-video", Model: h3Model, Count: 1, GenerationType: "TEXT_TO_VIDEO", Size: "736x736", DurationSeconds: sql.NullInt32{Int32: 4, Valid: true}}
			_, err := generateVideo(context.Background(), nil, job, ProviderConfig{Model: h3Model, BaseURL: "https://h3.coolhs.com/v1", APIKey: "secret-channel-key", AllowPrivateNetwork: true}, time.Millisecond)
			failure := classifyProviderFailure(err)
			wantCode := errorProviderRequestInvalid
			if test.name == "policy" {
				wantCode = errorProviderPolicyRejected
			}
			if failure.Code != wantCode || failure.Retryable || failure.HandoffUnknown || failure.ResolvedAfterSubmit != (test.name == "policy") {
				t.Fatalf("classification changed: %+v", failure)
			}
			var log bytes.Buffer
			NewJSONLogger(&log, slog.LevelInfo).Error("生成任务处理失败", "error", err)
			for _, want := range append(test.want, "H3 提交任务") {
				if !strings.Contains(failure.Message, want) || !strings.Contains(log.String(), want) {
					t.Fatalf("missing diagnostic %q: %+v %s", want, failure, log.String())
				}
			}
			for _, forbidden := range []string{"secret-channel-key", "h3.coolhs.com", "secret-media-token", "private-prompt", "private-token"} {
				if strings.Contains(failure.Message+log.String(), forbidden) {
					t.Fatalf("diagnostic leaked %q", forbidden)
				}
			}
		})
	}
}

func TestH3PollingAndTerminalDiagnostics(t *testing.T) {
	for _, pollingError := range []bool{false, true} {
		t.Run(fmt.Sprint(pollingError), func(t *testing.T) {
			dedicatedTestClient(t, func(w http.ResponseWriter, r *http.Request) {
				if r.Method == http.MethodPost {
					fmt.Fprint(w, `{"job":{"id":"task-1","status":"pending"}}`)
					return
				}
				if pollingError {
					w.WriteHeader(http.StatusServiceUnavailable)
					fmt.Fprint(w, `{"error":"upstream_busy","message":"查询暂时不可用"}`)
					return
				}
				fmt.Fprint(w, `{"job":{"id":"task-1","status":"failed","error":"渲染失败 RB-SECRET-CARD https://h3.coolhs.com/api/v1/jobs/task-1/video"}}`)
			})
			job := GenerationJob{ID: "failed-video", Model: h3Model, Count: 1, GenerationType: "TEXT_TO_VIDEO", Size: "736x736", DurationSeconds: sql.NullInt32{Int32: 4, Valid: true}}
			_, err := generateVideo(context.Background(), nil, job, ProviderConfig{Model: h3Model, BaseURL: "https://h3.coolhs.com/v1", AllowPrivateNetwork: true}, time.Millisecond)
			failure := classifyProviderFailure(err)
			if pollingError {
				if failure.Code != errorHandoffUnknown || !failure.HandoffUnknown || failure.ResolvedAfterSubmit || !strings.Contains(failure.Message, "H3 查询任务：HTTP 503 / upstream_busy：查询暂时不可用") {
					t.Fatalf("poll outcome changed or diagnostic missing: %+v", failure)
				}
			} else if failure.Code != errorProviderGenerationFailed || !failure.ResolvedAfterSubmit || failure.HandoffUnknown || !strings.Contains(failure.Message, "渲染失败") {
				t.Fatalf("terminal diagnosis missing: %+v", failure)
			}
			if strings.Contains(failure.Message+safeLogError(err), "RB-SECRET-CARD") || strings.Contains(failure.Message+safeLogError(err), "h3.coolhs.com") {
				t.Fatal("terminal details leaked credentials or media")
			}
		})
	}
}

func TestH3DiagnosticTextIsBoundedAndRedacted(t *testing.T) {
	detail := "api_key=hidden-key Bearer hidden-bearer token=hidden-token sk-hidden-secret data:image/png;base64,hidden-pixels /api/v1/uploads/private.png h3.coolhs.com/private //cdn.example.test/object?sig=hidden-signature /media/private.mp4 \x00\u202e" + strings.Repeat("长", 1200)
	failure := withH3Diagnostic(ContractFailure{Code: errorProviderRequestInvalid}, "测试", detail, "")
	for _, forbidden := range []string{"hidden-", "private.png", "coolhs.com", "cdn.example.test", "private.mp4", "\x00", "\u202e"} {
		if strings.Contains(failure.Message, forbidden) {
			t.Fatalf("unsafe diagnostic: %q", forbidden)
		}
	}
	if len([]rune(failure.Message)) > 1003 || !json.Valid([]byte(fmt.Sprintf("%q", failure.Message))) {
		t.Fatal("diagnostic is not bounded valid text")
	}
}

func TestH3MalformedResponsesIdentifyStage(t *testing.T) {
	for _, stage := range []string{"提交", "查询", "上传"} {
		t.Run(stage, func(t *testing.T) {
			dedicatedTestClient(t, func(w http.ResponseWriter, r *http.Request) {
				if stage == "查询" && r.Method == http.MethodPost {
					fmt.Fprint(w, `{"job":{"id":"task-1","status":"pending"}}`)
					return
				}
				fmt.Fprint(w, `{}`)
			})
			provider := ProviderConfig{Model: h3Model, BaseURL: "https://h3.coolhs.com/api/v1", AllowPrivateNetwork: true}
			var err error
			if stage == "上传" {
				_, err = uploadH3Images(context.Background(), provider, []SourceImage{{Data: imageHistoryPNG(t), MimeType: "image/png"}})
			} else {
				job := GenerationJob{ID: "malformed-video", Model: h3Model, Count: 1, GenerationType: "TEXT_TO_VIDEO", Size: "736x736", DurationSeconds: sql.NullInt32{Int32: 4, Valid: true}}
				_, err = generateVideo(context.Background(), nil, job, provider, time.Millisecond)
			}
			failure := classifyProviderFailure(err)
			if !strings.Contains(failure.Message, "解析"+stage+"响应") || !strings.Contains(safeLogError(err), "解析"+stage+"响应") || failure.HandoffUnknown != (stage != "上传") || failure.Retryable != (stage == "上传") {
				t.Fatalf("wrong malformed-response diagnosis: %+v", failure)
			}
		})
	}
}

func TestH3WaitCancellationKeepsCause(t *testing.T) {
	dedicatedTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Fatal("cancelled task continued polling")
		}
		fmt.Fprint(w, `{"job":{"id":"task-1","status":"pending"}}`)
	})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ctx = withProviderLifecycle(ctx, nil, nil, func(context.Context, string) error { cancel(); return nil })
	job := GenerationJob{ID: "cancel-video", Model: h3Model, Count: 1, GenerationType: "TEXT_TO_VIDEO", Size: "736x736", DurationSeconds: sql.NullInt32{Int32: 4, Valid: true}}
	_, err := generateVideo(ctx, nil, job, ProviderConfig{Model: h3Model, BaseURL: "https://h3.coolhs.com/api/v1", AllowPrivateNetwork: true}, time.Minute)
	if !errors.Is(err, context.Canceled) || !strings.Contains(safeLogError(err), "H3 等待视频结果") {
		t.Fatalf("lost cancellation cause: %v", err)
	}
}

func TestExhaustedAttemptsRetainsSafeH3Diagnosis(t *testing.T) {
	previous := withH3Diagnostic(ContractFailure{Code: errorProviderUnavailable, Retryable: true}, "参考图上传", "HTTP 503 / upload_failed：存储暂时不可用", "")
	failure := exhaustedAttemptsFailure(previous)
	if failure.Code != errorMaxAttemptsExhausted || failure.Retryable || failure.HandoffUnknown || failure.ResolvedAfterSubmit || !strings.Contains(failure.Message, previous.Diagnostic) || failure.Diagnostic != previous.Diagnostic {
		t.Fatalf("last attempt lost its diagnosis or changed settlement: %+v", failure)
	}
	plain := exhaustedAttemptsFailure(ContractFailure{Code: errorProviderUnavailable, Message: "private vendor response", Retryable: true})
	if plain.Message != "渠道多次尝试后仍不可用" || plain.Diagnostic != "" {
		t.Fatal("other provider error behavior changed")
	}
}
