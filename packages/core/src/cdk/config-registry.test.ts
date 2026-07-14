// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

/**
 * CDK-side regression tests for the config registry IAM grant.
 *
 * History: finalizeConfigRegistry granted the handler only `s3:GetObject` on
 * the config object, with no `s3:ListBucket` on the bucket. When the config
 * object was absent to the caller (upload not yet propagated on a fresh
 * deploy), S3 answered GetObject with a 403 phrased as a ListBucket denial
 * instead of a 404; the runtime loader rethrows non-404 errors, so every
 * request crashed at cold start with an opaque "not authorized to perform:
 * s3:ListBucket" error. These tests pin the grant.
 */
import { test } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import type { Construct } from 'constructs';
import { finalizeConfigRegistry, registerConfig } from './config-registry.js';
import { DEFAULT_NODE_RUNTIME } from './node-version.js';

class StubStack extends cdk.Stack {
	public readonly handler: cdk.aws_lambda.Function;
	constructor(scope: Construct, id: string) {
		super(scope, id);
		this.handler = new cdk.aws_lambda.Function(this, 'StubHandler', {
			runtime: DEFAULT_NODE_RUNTIME,
			handler: 'index.handler',
			code: cdk.aws_lambda.Code.fromInline('exports.handler = async () => {};'),
		});
	}
}

function synth(): Template {
	const app = new cdk.App();
	const stack = new StubStack(app, 'teststack');
	// At least one entry is required, otherwise finalize is a no-op.
	registerConfig(stack, 'SOME_KEY', 'some-value');
	finalizeConfigRegistry(stack, stack.handler);
	return Template.fromStack(stack);
}

test('CDK: handler is granted s3:GetObject on the config object', () => {
	const template = synth();
	template.hasResourceProperties('AWS::IAM::Policy', {
		PolicyDocument: {
			Statement: Match.arrayWith([
				Match.objectLike({
					Action: 's3:GetObject',
					Effect: 'Allow',
				}),
			]),
		},
	});
});

test('CDK: handler is granted s3:ListBucket on the config bucket (regression)', () => {
	const template = synth();
	// Without this grant, a not-yet-present config object surfaces as a 403
	// ListBucket denial rather than a benign 404, crashing every request.
	template.hasResourceProperties('AWS::IAM::Policy', {
		PolicyDocument: {
			Statement: Match.arrayWith([
				Match.objectLike({
					Action: 's3:ListBucket',
					Effect: 'Allow',
				}),
			]),
		},
	});
});
