// Package storage is the S3 presign client (spec 03 §1 layout, 00 §stack).
// Public bucket: avatars, listings, menu images, announcement art.
// Private bucket: paid materials — never presigned for public GET; the
// sandbox page-stream endpoint (04 §9.7) is the only read path for buyers.
package storage

import (
	"context"
	"fmt"
	"io"
	"time"

	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"

	appconfig "vitbuddy/backend/internal/config"
)

type Client struct {
	s3            *s3.Client
	presigner     *s3.PresignClient
	bucket        string
	privateBucket string
}

func New(ctx context.Context, cfg *appconfig.Config) (*Client, error) {
	awsCfg, err := awsconfig.LoadDefaultConfig(ctx,
		awsconfig.WithRegion(cfg.S3Region),
		awsconfig.WithCredentialsProvider(
			credentials.NewStaticCredentialsProvider(cfg.S3AccessKey, cfg.S3SecretKey, "")),
	)
	if err != nil {
		return nil, fmt.Errorf("storage: %w", err)
	}
	s3Client := s3.NewFromConfig(awsCfg, func(o *s3.Options) {
		if cfg.S3Endpoint != "" {
			o.BaseEndpoint = &cfg.S3Endpoint
			o.UsePathStyle = true // MinIO
		}
	})
	// Presigning is offline signature math — the presign client never dials
	// the endpoint, so it can sign against the host clients will actually
	// use (CC_S3_PUBLIC_ENDPOINT) even when the server reaches MinIO over a
	// different network (e.g. docker service name vs. host localhost).
	presignClient := s3Client
	if cfg.S3PublicEndpoint != "" && cfg.S3PublicEndpoint != cfg.S3Endpoint {
		presignClient = s3.NewFromConfig(awsCfg, func(o *s3.Options) {
			o.BaseEndpoint = &cfg.S3PublicEndpoint
			o.UsePathStyle = true
		})
	}
	return &Client{
		s3:            s3Client,
		presigner:     s3.NewPresignClient(presignClient),
		bucket:        cfg.S3Bucket,
		privateBucket: cfg.S3PrivateBucket,
	}, nil
}

func (c *Client) bucketFor(private bool) string {
	if private {
		return c.privateBucket
	}
	return c.bucket
}

// EnsureBuckets creates both buckets if missing — dev/MinIO convenience,
// no-ops (or errors ignored) against real AWS where buckets are provisioned.
func (c *Client) EnsureBuckets(ctx context.Context) {
	for _, b := range []string{c.bucket, c.privateBucket} {
		bucket := b
		_, _ = c.s3.CreateBucket(ctx, &s3.CreateBucketInput{Bucket: &bucket})
	}
}

// PresignPut returns a presigned PUT URL (spec 04 §3.1, 10-minute expiry).
func (c *Client) PresignPut(ctx context.Context, key, contentType string, private bool) (string, error) {
	out, err := c.presigner.PresignPutObject(ctx, &s3.PutObjectInput{
		Bucket:      ptr(c.bucketFor(private)),
		Key:         &key,
		ContentType: &contentType,
	}, s3.WithPresignExpires(10*time.Minute))
	if err != nil {
		return "", err
	}
	return out.URL, nil
}

// PresignGet returns a presigned GET URL (5-minute expiry — spec 04 §9.5).
func (c *Client) PresignGet(ctx context.Context, key string, private bool) (string, error) {
	out, err := c.presigner.PresignGetObject(ctx, &s3.GetObjectInput{
		Bucket: ptr(c.bucketFor(private)),
		Key:    &key,
	}, s3.WithPresignExpires(5*time.Minute))
	if err != nil {
		return "", err
	}
	return out.URL, nil
}

// Get streams an object — used by the sandbox page-stream (04 §9.7).
func (c *Client) Get(ctx context.Context, key string, private bool) (io.ReadCloser, error) {
	out, err := c.s3.GetObject(ctx, &s3.GetObjectInput{
		Bucket: ptr(c.bucketFor(private)),
		Key:    &key,
	})
	if err != nil {
		return nil, err
	}
	return out.Body, nil
}

func ptr[T any](v T) *T { return &v }
