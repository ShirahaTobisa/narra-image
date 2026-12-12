package worker

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strconv"
	"strings"
	"time"
)

type ProviderConfig struct {
	APIKey              string
	BaseURL             string
	ChannelID           string
	Model               string
	Models              []string
	AllowPrivateNetwork bool
}

func (provider ProviderConfig) httpClient() *http.Client {
	var client *http.Client
	if provider.AllowPrivateNetwork {
		client = http.DefaultClient
	} else {
		client = newReferenceImageHTTPClient()
	}
	if isDedicatedModel(provider.Model) {
		cloned := *client
		cloned.CheckRedirect = func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }
		return &cloned
	}
	return client
}

type GeneratedImage struct {
	ID           string
	Height       *int
	URL          string
	Width        *int
	MediaStorage MediaStorage
	StorageKey   string
	MediaAssetID string
}

type imagePayload struct {
	Data []map[string]any `json:"data"`
}

const providerResponseMaxBytes = 128 * 1024 * 1024
const providerErrorBodyMaxBytes = 8 * 1024
const generationErrorMessageMaxBytes = 2 * 1024

func generateImages(ctx context.Context, storage *Storage, job GenerationJob, provider ProviderConfig) ([]GeneratedImage, error) {
	job.Model, provider.Model = strings.TrimSpace(job.Model), strings.TrimSpace(provider.Model)
	if err := validateDedicatedProvider(job.Model, provider); err != nil {
		return nil, err
	}
	if err := validateDedicatedJob(job); err != nil {
		return nil, err
	}
	if job.Count < 1 || job.Count > ImageMaxOutputCount {
		return nil, ContractFailure{Code: errorProviderRequestInvalid, Message: "图片生成数量必须为 1 到 4 张"}
	}
	if isPixaiModel(job.Model) {
		job.Size = pixaiRequestSize(job.Model, job.Size)
	}
	// 以渠道算出的模型为准：兜底渠道会把用户选的模型换成它自己的默认模型
	if provider.Model != "" {
		job.Model = provider.Model
	}

	sourceImages := []SourceImage{}
	var err error
	if job.GenerationType == "IMAGE_TO_IMAGE" {
		sourceImages, err = storage.loadImageSources(context.WithValue(ctx, imageInputJobContextKey{}, job.ID), job.SourceImageURLs)
		if err != nil {
			return nil, err
		}
		if len(sourceImages) == 0 {
			return nil, errors.New("请先上传参考图")
		}
	}

	var payload imagePayload
	if job.Model == seedreamModel {
		if err := validateDedicatedSources(sourceImages); err != nil {
			return nil, err
		}
		payload, err = generateSeedream(ctx, job, provider, sourceImages, 5*time.Second)
	} else if supportsResponsesImageGeneration(job.Model) {
		payload, err = generateWithResponsesImageTool(ctx, job, provider, sourceImages)
	} else if job.GenerationType == "IMAGE_TO_IMAGE" {
		payload, err = generateWithImageEdit(ctx, job, provider, sourceImages)
	} else {
		payload, err = generateWithImageGeneration(ctx, job, provider)
	}
	if err != nil {
		if isPixaiModel(job.Model) {
			var httpFailure ProviderHTTPError
			var contractFailure ContractFailure
			if (errors.As(err, &httpFailure) && httpFailure.StatusCode == http.StatusPaymentRequired) ||
				(errors.As(err, &contractFailure) && contractFailure.httpFailure != nil && contractFailure.httpFailure.StatusCode == http.StatusPaymentRequired) {
				return nil, ContractFailure{Code: errorProviderQuotaExhausted, Message: "渠道额度已用完，请稍后再试"}
			}
		}
		return nil, err
	}
	maximumOutputs := job.Count
	if job.GenerationType == "IMAGE_TO_IMAGE" {
		maximumOutputs = 1
	}
	if outputFormat(job) == "gif" {
		payload.Data = pickAnimatedItems(payload.Data, maximumOutputs)
	}
	if len(payload.Data) == 0 {
		return nil, ResultPersistError{Cause: errors.New("渠道没有返回图片结果")}
	}
	if len(payload.Data) > maximumOutputs {
		return nil, ResultPersistError{Cause: errors.New("渠道返回的图片数量超过本次请求的上限")}
	}

	records := make([]GeneratedImage, 0, len(payload.Data))
	for index, item := range payload.Data {
		imageID := cuidLikeID()
		record, err := normalizeGeneratedImage(imageOutputContext(ctx, index, imageID), storage, job, item, payload)
		if err != nil {
			return nil, err
		}
		record.ID = imageID
		records = append(records, record)
	}
	return records, nil
}

// 站内渠道（站长自己的 key）出图时的两条保护，用户自填渠道用的是他自己的 key，保持原样：
//  1. 每个请求带 safety_identifier（站内用户 ID 的 SHA-256，不暴露原 ID），
//     违规时 OpenAI 能认出是哪个用户（会不会只限制这个用户、不动整个账号，由 OpenAI 决定）；
//  2. 不转发用户选的宽松审核档（moderation=low），一律用上游默认。
func usesSiteChannel(job GenerationJob) bool {
	return job.ProviderMode != "CUSTOM"
}

func safetyIdentifier(job GenerationJob) string {
	sum := sha256.Sum256([]byte("narra-user:" + job.UserID))
	return hex.EncodeToString(sum[:])
}

func requestedModeration(job GenerationJob) string {
	if usesSiteChannel(job) || job.Moderation == "auto" {
		return ""
	}
	return job.Moderation
}

func generateWithImageGeneration(ctx context.Context, job GenerationJob, provider ProviderConfig) (imagePayload, error) {
	body := map[string]any{
		"model":  job.Model,
		"n":      job.Count,
		"prompt": job.Prompt,
		"size":   job.Size,
	}
	if !isPixaiModel(job.Model) {
		addOutputOptions(body, job)
		if moderation := requestedModeration(job); moderation != "" {
			body["moderation"] = moderation
		}
		if usesSiteChannel(job) {
			body["safety_identifier"] = safetyIdentifier(job)
		}
	}
	if job.Model != pixaiFlashModel && job.NegativePrompt.Valid && strings.TrimSpace(job.NegativePrompt.String) != "" {
		body["negative_prompt"] = job.NegativePrompt.String
	}
	if job.Seed.Valid {
		body["seed"] = job.Seed.Int32
	}

	responseBody, err := postJSON(
		ctx,
		endpoint(provider.BaseURL, "/images/generations"),
		provider,
		body,
		idempotencyHeaders(job.ID, "images-generations"),
	)
	if err != nil {
		return imagePayload{}, err
	}
	payload, err := parseImagePayload(responseBody)
	if err != nil {
		return imagePayload{}, ResultPersistError{Cause: err}
	}
	return payload, nil
}

func generateWithImageEdit(ctx context.Context, job GenerationJob, provider ProviderConfig, sourceImages []SourceImage) (imagePayload, error) {
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)

	fields := map[string]string{
		"model":  job.Model,
		"n":      "1",
		"prompt": job.Prompt,
		"size":   job.Size,
	}
	if !isPixaiModel(job.Model) {
		if job.Quality != "" && job.Quality != "auto" {
			fields["quality"] = job.Quality
		}
		if usesSiteChannel(job) {
			fields["safety_identifier"] = safetyIdentifier(job)
		}
		if job.OutputFormat != "" && job.OutputFormat != "png" {
			fields["output_format"] = job.OutputFormat
			if job.OutputCompression.Valid {
				fields["output_compression"] = strconv.Itoa(int(job.OutputCompression.Int32))
			}
		}
	}
	for key, value := range fields {
		if err := writer.WriteField(key, value); err != nil {
			return imagePayload{}, err
		}
	}

	for index, image := range sourceImages {
		part, err := createImageFormFile(writer, "image", image, index)
		if err != nil {
			return imagePayload{}, err
		}
		if _, err := part.Write(image.Data); err != nil {
			return imagePayload{}, err
		}
	}
	if err := writer.Close(); err != nil {
		return imagePayload{}, err
	}

	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint(provider.BaseURL, "/images/edits"), &body)
	if err != nil {
		return imagePayload{}, err
	}
	request.Header.Set("Authorization", "Bearer "+provider.APIKey)
	request.Header.Set("Content-Type", writer.FormDataContentType())
	request.Header.Set("Idempotency-Key", idempotencyKey(job.ID, "images-edits"))

	responseBody, err := doRequestWithClient(request, provider.httpClient())
	if err != nil {
		return imagePayload{}, err
	}
	payload, err := parseImagePayload(responseBody)
	if err != nil {
		return imagePayload{}, ResultPersistError{Cause: err}
	}
	return payload, nil
}

func generateWithResponsesImageTool(ctx context.Context, job GenerationJob, provider ProviderConfig, sourceImages []SourceImage) (imagePayload, error) {
	count := job.Count
	if job.GenerationType == "IMAGE_TO_IMAGE" {
		count = 1
	}

	results := make([]map[string]any, 0, count)
	for index := range count {
		requestBody := buildResponsesRequest(job, provider.BaseURL, sourceImages, shouldUseAnyrouterResponsesCompat(provider.BaseURL))
		items, err := createResponsesImageGeneration(
			ctx,
			provider,
			requestBody,
			responsesRequestID(job.ID, index),
		)
		if err != nil {
			var failure ContractFailure
			if len(results) > 0 && errors.As(err, &failure) {
				// Earlier calls already produced images; do not refund the whole batch.
				failure.ResolvedAfterSubmit = false
				return imagePayload{}, failure
			}
			return imagePayload{}, err
		}
		if len(items) != 1 {
			return imagePayload{}, ResultPersistError{Cause: errors.New("渠道单次图片工具调用必须返回一张图片")}
		}
		for _, item := range items {
			results = append(results, map[string]any{"b64_json": item})
		}
	}

	return imagePayload{Data: results}, nil
}

func buildResponsesRequest(job GenerationJob, providerBaseURL string, sourceImages []SourceImage, useAnyrouterCompat bool) map[string]any {
	tool := map[string]any{
		"type": "image_generation",
	}
	addOutputOptions(tool, job)
	if moderation := requestedModeration(job); moderation != "" {
		tool["moderation"] = moderation
	}
	if useAnyrouterCompat {
		tool["output_format"] = outputFormat(job)
	}
	if job.Size != "" && job.Size != "auto" {
		tool["size"] = job.Size
	}

	request := map[string]any{
		"input": buildResponsesInput(job.Prompt, sourceImages, useAnyrouterCompat),
		"model": job.Model,
		"tools": []any{tool},
	}
	if usesSiteChannel(job) {
		request["safety_identifier"] = safetyIdentifier(job)
	}
	if useAnyrouterCompat {
		request["stream"] = true
	}
	return request
}

func buildResponsesInput(prompt string, sourceImages []SourceImage, useAnyrouterCompat bool) any {
	if useAnyrouterCompat {
		if len(sourceImages) == 0 {
			return []any{
				map[string]any{
					"content": "你是一个图片生成助手。用户要求你生成图片时，你必须调用 image_generation 工具来生成图片，不要用文字描述图片内容。直接生成图片，不要多说任何话。",
					"role":    "system",
				},
				map[string]any{
					"content": "请生成以下描述的图片：" + prompt,
					"role":    "user",
				},
			}
		}
		content := make([]any, 0, len(sourceImages)+1)
		for _, image := range sourceImages {
			content = append(content, map[string]any{
				"image_url": imageDataURL(image),
				"type":      "input_image",
			})
		}
		content = append(content, map[string]any{
			"text": "请根据以下要求，对我提供的参考图片进行编辑修改，直接生成修改后的新图片。要求：" + prompt,
			"type": "input_text",
		})
		return []any{map[string]any{"content": content, "role": "user"}}
	}

	if len(sourceImages) == 0 {
		return prompt
	}

	content := make([]any, 0, len(sourceImages)+1)
	content = append(content, map[string]any{
		"text": prompt,
		"type": "input_text",
	})
	for _, image := range sourceImages {
		content = append(content, map[string]any{
			"image_url": imageDataURL(image),
			"type":      "input_image",
		})
	}
	return []any{map[string]any{"content": content, "role": "user"}}
}

func createResponsesImageGeneration(ctx context.Context, provider ProviderConfig, requestBody map[string]any, requestID string) ([]string, error) {
	headers := map[string]string{"Idempotency-Key": requestID}
	if shouldUseAnyrouterResponsesCompat(provider.BaseURL) {
		headers["chatgpt-account-id"] = ""
		headers["originator"] = "codex_cli_rs"
		headers["session_id"] = "narra-image-worker"
		headers["version"] = "0.122.0"
		headers["accept"] = "text/event-stream"
	}

	body, err := postJSON(ctx, endpoint(provider.BaseURL, "/responses"), provider, requestBody, headers)
	if err != nil {
		var httpFailure ProviderHTTPError
		if !errors.As(err, &httpFailure) ||
			httpFailure.StatusCode != http.StatusBadRequest ||
			!strings.Contains(strings.ToLower(httpFailure.Summary), "must be stream request") {
			return nil, err
		}
		requestBody["stream"] = true
		streamHeaders := map[string]string{}
		for key, value := range headers {
			streamHeaders[key] = value
		}
		streamHeaders["Idempotency-Key"] = requestID + ":stream"
		body, err = postJSON(ctx, endpoint(provider.BaseURL, "/responses"), provider, requestBody, streamHeaders)
		if err != nil {
			return nil, err
		}
	}

	if stream, ok := requestBody["stream"].(bool); ok && stream {
		return collectResponsesStreamResults(body)
	}

	var payload any
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, ResultPersistError{Cause: err}
	}
	results := collectImageResults(payload)
	if providerPolicyRefusal(payload) {
		return nil, providerPolicyRejection(len(results) == 0)
	}
	return results, nil
}

func responsesRequestID(jobID string, index int) string {
	if index <= 0 {
		return idempotencyKey(jobID, "responses")
	}
	return idempotencyKey(jobID, fmt.Sprintf("responses:%d", index+1))
}

func idempotencyHeaders(jobID string, operation string) map[string]string {
	return map[string]string{"Idempotency-Key": idempotencyKey(jobID, operation)}
}

func idempotencyKey(jobID string, operation string) string {
	return "narra-image:" + jobID + ":" + operation
}

func normalizeGeneratedImage(ctx context.Context, storage *Storage, job GenerationJob, item map[string]any, payload imagePayload) (GeneratedImage, error) {
	if b64JSON, ok := pickString(item, "b64_json"); ok {
		if len(b64JSON) > base64.StdEncoding.EncodedLen(int(ImageMaxBytes)) {
			return GeneratedImage{}, ResultPersistError{Cause: errors.New("生成图片超过 50MiB，无法保存")}
		}
		data, err := base64.StdEncoding.DecodeString(b64JSON)
		if err != nil {
			return GeneratedImage{}, ResultPersistError{Cause: errors.New("渠道图片编码无效")}
		}
		if len(data) == 0 || int64(len(data)) > ImageMaxBytes {
			return GeneratedImage{}, ResultPersistError{Cause: errors.New("生成图片为空或超过 50MiB，无法保存")}
		}
		dimensions := extractDimensionsFromMetadata(item)
		if dimensions == nil {
			dimensions = readImageDimensions(data)
		}
		persisted, err := storage.PersistImage(ctx, job.UserID, data, outputFormat(job), mimeTypeFromOutputFormat(job))
		if err != nil {
			return GeneratedImage{}, ResultPersistError{Cause: err}
		}
		return generatedImageRecord(persisted, dimensions), nil
	}

	if rawURL, ok := pickString(item, "url"); ok {
		dimensions := extractDimensionsFromMetadata(item)
		persisted, err := storage.PersistImageFromURL(
			ctx,
			job.UserID,
			rawURL,
			providerHTTPClient(job.ProviderMode != "CUSTOM"),
		)
		if err != nil {
			return GeneratedImage{}, ResultPersistError{Cause: err}
		}
		if dimensions == nil {
			dimensions = readImageDimensions(persisted.Data)
		}
		return generatedImageRecord(PersistedMedia{
			URL:          persisted.URL,
			MediaStorage: persisted.MediaStorage,
			StorageKey:   persisted.StorageKey,
			MediaAssetID: persisted.MediaAssetID,
		}, dimensions), nil
	}

	return GeneratedImage{}, ResultPersistError{Cause: errors.New("返回结果里没有可用图片")}
}

func generatedImageRecord(persisted PersistedMedia, dimensions *ImageDimensions) GeneratedImage {
	record := GeneratedImage{
		URL:          persisted.URL,
		MediaStorage: persisted.MediaStorage,
		StorageKey:   persisted.StorageKey,
		MediaAssetID: persisted.MediaAssetID,
	}
	if dimensions == nil {
		return record
	}
	record.Height = &dimensions.Height
	record.Width = &dimensions.Width
	return record
}

func addOutputOptions(target map[string]any, job GenerationJob) {
	if job.OutputFormat != "" && job.OutputFormat != "png" {
		target["output_format"] = job.OutputFormat
		if job.OutputCompression.Valid {
			target["output_compression"] = job.OutputCompression.Int32
		}
	}
	if job.Quality != "" && job.Quality != "auto" {
		target["quality"] = job.Quality
	}
}

func parseImagePayload(body []byte) (imagePayload, error) {
	var payload imagePayload
	if err := json.Unmarshal(body, &payload); err != nil {
		return imagePayload{}, err
	}
	return payload, nil
}

func postJSON(ctx context.Context, rawURL string, provider ProviderConfig, payload map[string]any, headers map[string]string) ([]byte, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, rawURL, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	request.Header.Set("Authorization", "Bearer "+provider.APIKey)
	request.Header.Set("Content-Type", "application/json")
	for key, value := range headers {
		request.Header.Set(key, value)
	}
	return doRequestWithClient(request, provider.httpClient())
}

func doRequest(request *http.Request) ([]byte, error) {
	return doRequestWithClient(request, http.DefaultClient)
}

func doRequestWithClient(request *http.Request, client *http.Client) ([]byte, error) {
	if request.Method != http.MethodGet && request.Method != http.MethodHead {
		// mutation 请求不能依赖 net/http 的透明重放或自动重定向；否则应用层
		// 无法证明连接错误发生前是否已经把请求写给某个上游 hop。
		request.GetBody = nil
		baseClient := client
		if baseClient == nil {
			baseClient = http.DefaultClient
		}
		clonedClient := *baseClient
		clonedClient.CheckRedirect = func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		}
		client = &clonedClient
	}
	if err := markProviderSubmitting(request.Context()); err != nil {
		return nil, err
	}
	response, err := client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()

	if response.StatusCode < 200 || response.StatusCode >= 300 {
		body, truncated, err := readBodyWithLimit(response.Body, providerErrorBodyMaxBytes)
		if err != nil {
			return nil, err
		}
		summary := strings.TrimSpace(string(body))
		if truncated {
			summary += "…（错误响应已截断）"
		}
		if providerPolicyErrorBody(body) {
			failure := providerPolicyRejection(true)
			failure.httpFailure = &ProviderHTTPError{StatusCode: response.StatusCode, Summary: summary}
			return nil, failure
		}
		return nil, ProviderHTTPError{
			NotSubmitted: response.StatusCode == http.StatusTooManyRequests ||
				providerExplicitlyRejected(response.Header),
			StatusCode: response.StatusCode,
			Summary:    summary,
		}
	}
	if err := markProviderSubmitted(
		request.Context(),
		providerRequestIDFromHeader(response.Header),
	); err != nil {
		return nil, err
	}

	if response.ContentLength > providerResponseMaxBytes {
		return nil, errors.New("渠道响应过大")
	}
	body, truncated, err := readBodyWithLimit(response.Body, providerResponseMaxBytes)
	if err != nil {
		return nil, err
	}
	if truncated {
		return nil, errors.New("渠道响应过大")
	}
	return body, nil
}

func readBodyWithLimit(body io.Reader, limit int64) ([]byte, bool, error) {
	data, err := io.ReadAll(io.LimitReader(body, limit+1))
	if err != nil {
		return nil, false, err
	}
	if int64(len(data)) > limit {
		return data[:limit], true, nil
	}
	return data, false, nil
}

func truncateGenerationErrorMessage(message string) string {
	validMessage := strings.ToValidUTF8(message, "�")
	if len(validMessage) <= generationErrorMessageMaxBytes {
		return validMessage
	}
	cutoff := generationErrorMessageMaxBytes
	for cutoff > 0 && validMessage[cutoff]&0xc0 == 0x80 {
		cutoff--
	}
	return validMessage[:cutoff] + "…（错误信息已截断）"
}

func collectResponsesStreamResults(body []byte) ([]string, error) {
	results := []string{}
	seen := map[string]bool{}
	refused := false
	terminal, parseFailed := false, false
	scanner := bufio.NewScanner(bytes.NewReader(body))
	scanner.Buffer(make([]byte, 1024), 64*1024*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		payload := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if payload == "" {
			continue
		}
		if payload == "[DONE]" {
			terminal = true
			continue
		}
		var value any
		if err := json.Unmarshal([]byte(payload), &value); err != nil {
			parseFailed = true
			continue
		}
		if event, ok := value.(map[string]any); ok {
			switch event["type"] {
			case "response.completed", "response.failed", "response.incomplete":
				terminal = true
			}
		}
		refused = refused || providerPolicyRefusal(value)
		for _, result := range collectImageResults(value) {
			if !seen[result] {
				seen[result] = true
				results = append(results, result)
			}
		}
	}
	if refused {
		return nil, providerPolicyRejection(terminal && !parseFailed && len(results) == 0 && scanner.Err() == nil)
	}
	return results, nil
}

func collectImageResults(value any) []string {
	results := []string{}
	var visit func(any)
	visit = func(current any) {
		switch typed := current.(type) {
		case []any:
			for _, item := range typed {
				visit(item)
			}
		case map[string]any:
			if result, ok := typed["result"].(string); ok && looksLikeImageBase64Result(result) {
				results = append(results, result)
			}
			for _, item := range typed {
				visit(item)
			}
		}
	}
	visit(value)
	return results
}

func extractDimensionsFromMetadata(item map[string]any) *ImageDimensions {
	if size, ok := pickString(item, "size"); ok {
		if dimensions := parseSizeString(size); dimensions != nil {
			return dimensions
		}
	}
	width, widthOK := pickNumber(item, "width", "actual_width", "actualWidth")
	height, heightOK := pickNumber(item, "height", "actual_height", "actualHeight")
	if widthOK && heightOK && width > 0 && height > 0 {
		return &ImageDimensions{Height: height, Width: width}
	}
	return nil
}

func parseSizeString(value string) *ImageDimensions {
	parts := strings.FieldsFunc(strings.TrimSpace(value), func(r rune) bool {
		return r == 'x' || r == 'X' || r == '×'
	})
	if len(parts) != 2 {
		return nil
	}
	width, errWidth := strconv.Atoi(strings.TrimSpace(parts[0]))
	height, errHeight := strconv.Atoi(strings.TrimSpace(parts[1]))
	if errWidth != nil || errHeight != nil || width <= 0 || height <= 0 {
		return nil
	}
	return &ImageDimensions{Height: height, Width: width}
}

func pickString(item map[string]any, key string) (string, bool) {
	value, ok := item[key].(string)
	return value, ok && value != ""
}

func pickNumber(item map[string]any, keys ...string) (int, bool) {
	for _, key := range keys {
		switch value := item[key].(type) {
		case float64:
			return int(value), value > 0
		case int:
			return value, value > 0
		}
	}
	return 0, false
}

func endpoint(baseURL string, suffix string) string {
	return strings.TrimRight(baseURL, "/") + suffix
}

func outputFormat(job GenerationJob) string {
	if job.OutputFormat == "" {
		return "png"
	}
	return job.OutputFormat
}

func mimeTypeFromOutputFormat(job GenerationJob) string {
	switch outputFormat(job) {
	case "jpeg", "jpg":
		return "image/jpeg"
	case "webp":
		return "image/webp"
	case "gif":
		return "image/gif"
	default:
		return "image/png"
	}
}

// 有的渠道出 GIF 时 data 里不止一项，动图那一项标着 animated=true（或只标 output_format=gif）。
// 只留标着动图的，最多留请求的张数；一项都没标的（官方接口只给 b64_json）原样返回，照常按张数检查。
// 留下的项和别的结果一样由 normalizeGeneratedImage 下载后存成本站图片，用户拿不到渠道的链接。
func pickAnimatedItems(items []map[string]any, limit int) []map[string]any {
	animated := []map[string]any{}
	for _, item := range items {
		flag, flagged := item["animated"].(bool)
		format, _ := item["output_format"].(string)
		if flag || (!flagged && strings.EqualFold(format, "gif")) {
			animated = append(animated, item)
		}
	}
	if len(animated) == 0 {
		return items
	}
	return animated[:min(len(animated), limit)]
}

func imageDataURL(image SourceImage) string {
	mimeType := imageMimeType(image.MimeType, image.Data)
	return fmt.Sprintf("data:%s;base64,%s", mimeType, base64.StdEncoding.EncodeToString(image.Data))
}

func createImageFormFile(writer *multipart.Writer, fieldName string, image SourceImage, index int) (io.Writer, error) {
	fileName := strings.TrimSpace(image.FileName)
	if fileName == "" {
		fileName = fmt.Sprintf("source-%d.%s", index+1, extensionFromMime(imageMimeType(image.MimeType, image.Data)))
	}

	header := make(textproto.MIMEHeader)
	header.Set("Content-Disposition", mime.FormatMediaType("form-data", map[string]string{
		"name":     fieldName,
		"filename": fileName,
	}))
	header.Set("Content-Type", imageMimeType(image.MimeType, image.Data))
	return writer.CreatePart(header)
}

func supportsResponsesImageGeneration(modelID string) bool {
	return supportsResponsesModelID(modelID)
}

func shouldUseAnyrouterResponsesCompat(baseURL string) bool {
	lower := strings.ToLower(baseURL)
	return strings.Contains(lower, "anyrouter")
}

func looksLikeImageBase64Result(value string) bool {
	return len(value) > 1000 ||
		strings.HasPrefix(value, "iVBOR") ||
		strings.HasPrefix(value, "/9j/") ||
		strings.HasPrefix(value, "UklGR") ||
		strings.HasPrefix(value, "R0lG")
}
