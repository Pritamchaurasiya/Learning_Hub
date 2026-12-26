"""
AI Engine Views - API endpoints for ML-powered features.
"""
import logging
import random
import math

from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework import serializers, status as drf_status
from django.http import StreamingHttpResponse
from django.views.decorators.cache import cache_page
from drf_spectacular.utils import extend_schema, inline_serializer

from apps.core.throttles import AIChatRateThrottle, AIGenerationThrottle, AICriticRateThrottle
from apps.courses.models import Course
from apps.courses.serializers import CourseListSerializer

from .services import (
    UserBehaviorService,
    CourseAnalyticsService,
    ContentService,
)
from .models import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    Intervention,
    LearnerProfile,
    UserEvent,
    CourseEmbedding,
)
from .tutor_service import TutorService
from .world_models import run_world_model_experiment
from .causal_inference import run_causal_experiment, CausalGraph, InterventionEngine

logger = logging.getLogger(__name__)

# Lazy import to avoid cascading import errors from ai_client.py
def get_curriculum_service():
    from .curriculum_service import CurriculumService
    return CurriculumService


# =============================================================================
# PHASE 34: GOD MODE AI - WORLD MODELS & CAUSAL INFERENCE
# =============================================================================

@extend_schema(
    description="Get current world model state."
)
@api_view(['GET'])
@permission_classes([AllowAny])
def get_world_model_state(request):
    """
    Get current world model state.
    Returns the current state of the world model for visualization.
    """
    try:
        result = run_world_model_experiment(n_episodes=1)
        return Response({
            'status': 'success',
            'data': {
                'state': result,
                'message': 'World model initialized and ready'
            }
        })
    except Exception as e:
        return Response({
            'status': 'error',
            'message': str(e)
        }, status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR)




@extend_schema(
    description="Get causal graph structure."
)
@api_view(['GET'])
@permission_classes([AllowAny])
def get_causal_graph(request):
    """
    Get causal graph structure.
    Returns the causal graph for visualization.
    """
    try:
        result = run_causal_experiment()
        return Response({
            'status': 'success',
            'data': {
                'graph_edges': result.get('graph_edges', 0),
                'discovered_edges': result.get('discovered_edges', 0),
                'ate_smoking_cancer': result.get('ate_smoking_cancer', 0),
                'counterfactual_tested': result.get('counterfactual_tested', False)
            }
        })
    except Exception as e:
        return Response({
            'status': 'error',
            'message': str(e)
        }, status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR)




@extend_schema(
    request={'application/json': {'properties': {
        'intervention': {'type': 'object', 'description': 'Variables to intervene on'}
    }}},
    description="Perform causal intervention."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def perform_intervention(request):
    """
    Perform causal intervention.
    Applies intervention to causal graph and computes counterfactual.
    """
    try:
        intervention = request.data.get('intervention', {})
        
        if not intervention:
            return Response({
                'status': 'error',
                'message': 'Intervention data is required'
            }, status=drf_status.HTTP_400_BAD_REQUEST)
        
        # Create a simple causal graph for demonstration
        from .causal_inference import CausalGraph, InterventionEngine
        graph = CausalGraph()
        
        # Add some example variables
        graph.add_variable("smoking", [0, 1])
        graph.add_variable("cancer", [0, 1])
        graph.add_variable("genetics", [0, 1])
        
        graph.add_edge("smoking", "cancer", strength=0.3)
        graph.add_edge("genetics", "cancer", strength=0.2)
        
        # Setup intervention engine
        engine = InterventionEngine(graph)
        
        # Perform intervention
        result = engine.do(intervention, {})
        
        return Response({
            'status': 'success',
            'data': {
                'intervention_applied': intervention,
                'result': result
            }
        })
    except Exception as e:
        return Response({
            'status': 'error',
            'message': str(e)
        }, status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR)




@extend_schema(
    responses={200: CourseListSerializer(many=True)},
    description="Get personalized course recommendations for the authenticated user."
)


@extend_schema(
    description="Get courses trending in the last week."
)
@api_view(['GET'])
@permission_classes([AllowAny])
@cache_page(60 * 15)
def get_trending(request):
    """
    Get trending courses.

    Returns courses with high recent enrollment rates.
    """
    days = int(request.query_params.get('days', 7))
    limit = int(request.query_params.get('limit', 10))

    courses = Course.objects.filter(is_published=True).order_by('-enrollment_count')[:limit]
    serializer = CourseListSerializer(courses, many=True)

    return Response({
        'status': 'success',
        'data': serializer.data
    })


@extend_schema(
    description="Get learning statistics for the authenticated user."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_learning_stats(request):
    """
    Get user's learning statistics.

    Returns:
    - Total courses enrolled
    - Completion rate
    - Average progress
    - Favorite categories
    """
    stats = UserBehaviorService.get_user_learning_stats(request.user)

    return Response({
        'status': 'success',
        'data': stats
    })


@extend_schema(
    description="Get popular course categories."
)
@api_view(['GET'])
@permission_classes([AllowAny])
@cache_page(60 * 15)
def get_popular_categories(request):
    """
    Get most popular course categories.

    Sorted by total student count.
    """
    limit = int(request.query_params.get('limit', 10))
    categories = CourseAnalyticsService.get_popular_categories(limit=limit)

    return Response({
        'status': 'success',
        'data': categories
    })


@extend_schema(
    description="Get all user progress across enrollments and assessments."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_all_progress(request):
    """
    Get all user progress including course enrollments and assessment attempts.
    """
    from apps.courses.models import Enrollment
    from apps.ai_engine.models import AssessmentAttempt
    
    enrollments = Enrollment.objects.filter(user=request.user).select_related('course')
    assessments = AssessmentAttempt.objects.filter(user=request.user).select_related('assessment')
    
    enrollment_data = [
        {
            'course_id': e.course.id,
            'course_title': e.course.title,
            'progress_percentage': e.progress_percentage,
            'completed_at': e.completed_at,
        }
        for e in enrollments
    ]
    
    assessment_data = [
        {
            'assessment_id': a.assessment.id,
            'assessment_title': a.assessment.title,
            'score': a.score,
            'percentage': a.percentage,
            'passed': a.passed,
            'completed_at': a.submitted_at,
        }
        for a in assessments
    ]
    
    return Response({
        'status': 'success',
        'data': {
            'enrollments': enrollment_data,
            'assessments': assessment_data,
        }
    })


@extend_schema(
    description="Get the list of available learning modules."
)
@api_view(['GET'])
@permission_classes([AllowAny])
def get_curriculum(request):
    """
    Get the list of Research Scientist learning modules.
    """
    from django.conf import settings

    learning_dir = settings.BASE_DIR / 'learning'
    modules = []

    if learning_dir.exists():
        # Sort files to ensure 01 comes before 15
        for f in sorted(learning_dir.glob('*.md')):
            if f.name.lower() in ['readme.md', 'django_backend_guide.md']:
                continue
            # Simple parsing of title
            try:
                content = f.read_text(encoding='utf-8')
                first_line = content.split('\n')[0]
                title = first_line.replace('#', '').strip()
            except Exception:
                title = f.name

            modules.append({
                'id': f.name,
                'title': title,
                'filename': f.name,
            })

    return Response({
        'status': 'success',
        'data': modules
    })


@extend_schema(
    description="Get the content of a specific learning module."
)
@api_view(['GET'])
@permission_classes([AllowAny])
def get_module_content(request, filename):
    """
    Get the markdown content of a module.
    """
    from django.conf import settings

    learning_dir = settings.BASE_DIR / 'learning'
    file_path = learning_dir / filename

    # Security check: ensure file is within learning_dir
    if not file_path.resolve().is_relative_to(learning_dir.resolve()):
        return Response(
            {'error': 'Invalid path'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )

    if file_path.exists():
        content = file_path.read_text(encoding='utf-8')
        return Response({
            'status': 'success',
            'data': {
                'filename': filename,
                'content': content
            }
        })

    return Response(
        {'error': 'Module not found'},
        status=drf_status.HTTP_404_NOT_FOUND
    )


# =============================================================================
# QUIZ & ASSESSMENT ENDPOINTS (Updated for new Assessment model)
# =============================================================================

@extend_schema(
    responses={200: 'AssessmentSerializer'},
    description="Get assessment for a specific module (Generates if missing)."
)
@api_view(['GET'])
@permission_classes([AllowAny])
def get_quiz(request, module_slug):
    """Get or generate the quiz for a specific module."""
    from .quiz_service import QuizService
    from django.conf import settings
    
    # Try to find existing assessment first
    try:
        assessment = Assessment.objects.prefetch_related(
            'questions__choices'
        ).get(slug=module_slug)
        # TODO: Add AssessmentSerializer
        return Response({
            'status': 'success',
            'data': {
                'id': assessment.id,
                'title': assessment.title,
                'slug': assessment.slug,
                'description': assessment.description,
                'questions': [
                    {
                        'id': q.id,
                        'text': q.text,
                        'question_type': q.question_type,
                        'order': q.order,
                        'choices': [
                            {'id': c.id, 'text': c.text, 'is_correct': c.is_correct, 'order': c.order}
                            for c in q.choices.all()
                        ]
                    }
                    for q in assessment.questions.all()
                ]
            }
        })
    except Assessment.DoesNotExist:
        # Try to find content and generate
        learning_dir = settings.BASE_DIR / 'learning'
        candidates = list(learning_dir.glob(f"{module_slug}*"))
        content = ""
        if candidates and candidates[0].exists():
            content = candidates[0].read_text(encoding='utf-8')
        
        if not content:
            return Response(
                {'error': 'Module content not found, cannot generate quiz.'},
                status=drf_status.HTTP_404_NOT_FOUND
            )

        quiz = QuizService.get_or_generate_quiz(module_slug, content)
        if quiz:
            # The QuizService returns the old ResearchQuiz model
            # We need to update QuizService to use the new Assessment model
            serializer = ResearchQuizSerializer(quiz)
            return Response({'status': 'success', 'data': serializer.data})
        else:
            return Response(
                {'error': 'Failed to generate quiz.'},
                status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR
            )


@extend_schema(
    request='QuizSubmissionSerializer',
    description="Submit answers for a quiz and get graded results."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIChatRateThrottle])
def submit_quiz(request, module_slug):
    """Grade a quiz submission and award XP."""
    from django.utils import timezone
    from .models import Assessment, AssessmentAttempt, AssessmentAnswer, AssessmentChoice

    try:
        assessment = Assessment.objects.prefetch_related(
            'questions__choices'
        ).get(slug=module_slug)
    except Assessment.DoesNotExist:
        return Response(
            {'error': 'Quiz not found'},
            status=drf_status.HTTP_404_NOT_FOUND
        )

    answers = request.data.get('answers', {})
    correct_count = 0
    total_questions = assessment.questions.count()

    for question in assessment.questions.all():
        submitted_choice_id = answers.get(str(question.id))
        if submitted_choice_id:
            correct_choice = question.choices.filter(is_correct=True).first()
            if correct_choice and str(correct_choice.id) == str(submitted_choice_id):
                correct_count += 1

    passed = correct_count >= (total_questions * 0.7)  # 70% pass threshold

    # Create assessment attempt
    attempt = AssessmentAttempt.objects.create(
        user=request.user,
        assessment=assessment,
        session_token=f"{request.user.id}_{assessment.id}_{timezone.now().timestamp()}",
        status='submitted',
        score=correct_count,
        max_score=total_questions,
        percentage=(correct_count / total_questions * 100) if total_questions > 0 else 0,
        passed=passed,
        submitted_at=timezone.now(),
        time_taken_seconds=request.data.get('time_taken_seconds', 0),
    )

    # Create answers
    for question in assessment.questions.all():
        submitted_choice_id = answers.get(str(question.id))
        is_correct = False
        if submitted_choice_id:
            correct_choice = question.choices.filter(is_correct=True).first()
            if correct_choice and str(correct_choice.id) == str(submitted_choice_id):
                is_correct = True
        
        AssessmentAnswer.objects.create(
            attempt=attempt,
            question=question,
            is_correct=is_correct,
            marks_obtained=1 if is_correct else 0,
            answered_at=timezone.now(),
        )
        if submitted_choice_id:
            correct_choice = AssessmentChoice.objects.filter(id=submitted_choice_id).first()
            if correct_choice:
                # We'll handle the M2M relationship here
                pass

    # Award XP if passed
    xp_awarded = 0
    if passed:
        try:
            user_xp = request.user.xp
            xp_awarded = assessment.xp_reward
            user_xp.add_xp(xp_awarded)
        except Exception as e:
            logger.info("Could not award XP: %s", e)

    # Generate remediation if failed
    remedial_content = None
    if not passed:
        try:
            from .remediation_service import RemediationService
            wrong_question_texts = []
            for question in assessment.questions.all():
                submitted_choice_id = answers.get(str(question.id))
                is_correct = False
                if submitted_choice_id:
                    correct_choice = question.choices.filter(is_correct=True).first()
                    if correct_choice and str(correct_choice.id) == str(submitted_choice_id):
                        is_correct = True
                if not is_correct:
                    wrong_question_texts.append(question.text)

            if wrong_question_texts:
                plan = RemediationService.generate_remedial_plan(
                    user=request.user,
                    module_slug=module_slug,
                    quiz_title=assessment.title,
                    wrong_answers_context=wrong_question_texts[:5]
                )
                if plan:
                    remedial_content = plan.root_cause_analysis
        except Exception as e:
            logger.error("Failed to generate remedial plan: %s", e)

    return Response({
        'status': 'success',
        'data': {
            'score': correct_count,
            'total': total_questions,
            'passed': passed,
            'xp_awarded': xp_awarded,
            'remedial_content': remedial_content,
            'attempt_id': attempt.id,
        }
    })


# =============================================================================
# AI TUTOR ENDPOINTS
# =============================================================================

@extend_schema(
    request={'application/json': {'properties': {
        'question': {'type': 'string'},
        'module_filename': {'type': 'string'}
    }}},
    responses={200: {'properties': {'answer': {'type': 'string'}}}},
    description="Ask the AI Tutor a question about a module."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIChatRateThrottle])
def ask_tutor(request):
    """
    Ask the AI tutor a question.
    """
    from .schemas import AskTutorSchema
    from pydantic import ValidationError
    
    try:
        validated = AskTutorSchema(**request.data)
        question = validated.question
        module_filename = validated.module_filename
    except ValidationError as e:
        return Response(
            {'error': e.errors()},
            status=drf_status.HTTP_400_BAD_REQUEST
        )

    answer = TutorService.get_answer(module_filename, question)

    return Response({
        'status': 'success',
        'data': {
            'answer': answer
        }
    })


@extend_schema(
    request={
        'application/json': {
            'properties': {
                'topic': {'type': 'string', 'example': 'Quantum Computing'}
            }
        }
    },
    description="Generate a custom AI curriculum for a topic."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIGenerationThrottle]) 
def generate_curriculum(request):
    """
    Generate a custom curriculum.
    """
    CurriculumService = get_curriculum_service()
    topic = request.data.get('topic')
    if not topic or len(topic) < 3:
         return Response(
            {'error': 'Valid topic is required (min 3 chars).'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
     
    data = CurriculumService.generate_curriculum(topic)
    
    if "error" in data:
         return Response(
            {'error': data['error']},
            status=drf_status.HTTP_503_SERVICE_UNAVAILABLE
        )
    
    # Persist to DB
    try:
        course = CurriculumService.save_curriculum_to_db(request.user, data)
        data['course_id'] = course.id
        data['course_slug'] = course.slug
    except Exception as e:
        logger.error(f"Failed to save generated course: {e}")
    
    return Response({
        'status': 'success',
        'data': data
    })


@extend_schema(
    description="Stream the answer from AI Tutor (Server-Sent-Events style)."
)
@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AIChatRateThrottle])
def stream_ask_tutor(request):
    """
    Stream the AI tutor's answer using Server-Sent Events (SSE).
    """
    import json
    question = request.data.get('question') or request.data.get('message') or request.data.get('prompt') or ''
    context = request.data.get('context') or {}
    module_filename = request.data.get('module_filename') or (context.get('filename') if isinstance(context, dict) else None) or '01_research_methodology.md'

    if not question.strip():
        return Response(
            {'status': 'error', 'message': 'Question/message is required.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )

    def event_stream():
        for chunk in TutorService.get_answer_stream(module_filename, question):
            payload = json.dumps({'text': chunk})
            yield f"data: {payload}\n\n"
        yield "data: [DONE]\n\n"

    response = StreamingHttpResponse(event_stream(), content_type='text/event-stream')
    response['Cache-Control'] = 'no-cache'
    response['X-Accel-Buffering'] = 'no'
    return response


@extend_schema(
    request={
        'application/json': {
            'properties': {
                'text': {'type': 'string'}
            }
        }
    },
    responses={200: {'properties': {'summary': {'type': 'string'}}}},
    description="Summarize the provided text."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIChatRateThrottle])
def summarize_content(request):
    """
    Summarize the provided text using the AI engine.
    """
    from .schemas import SummarizeRequestSchema
    from pydantic import ValidationError
    
    try:
        validated = SummarizeRequestSchema(**request.data)
        text = validated.text
    except ValidationError as e:
        return Response(
            {'error': e.errors()},
            status=drf_status.HTTP_400_BAD_REQUEST
        )

    summary = ContentService.summarize_text(text)

    return Response({
        'status': 'success',
        'data': {
            'summary': summary
        }
    })


# =============================================================================
# AUDIO/VOICE ENDPOINTS
# =============================================================================

@extend_schema(
    responses={200: {'properties': {'transcription': {'type': 'string'}, 'ai_response': {'type': 'string'}}}},
    description="Transcribe audio and get AI response."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIChatRateThrottle])
def transcribe_audio_view(request):
    """
    Handle voice input: Transcribe -> Ask Tutor.
    """
    from .ai_client import AIClient
    
    from .schemas import TranscribeAudioSchema
    from pydantic import ValidationError

    audio_file = request.FILES.get('audio')
    
    try:
        validated = TranscribeAudioSchema(**request.data.dict() if hasattr(request.data, 'dict') else request.data)
        module_filename = validated.module_filename
    except ValidationError as e:
        return Response(
            {'error': e.errors()},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
    
    if not audio_file:
         return Response(
            {'error': 'Audio file is required.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
        
    # Transcribe
    try:
        audio_bytes = audio_file.read()
        transcription = AIClient.transcribe_audio(
            audio_bytes, 
            mime_type=audio_file.content_type or "audio/mp3"
        )
        
        if not transcription:
             return Response(
                {'error': 'Could not transcribe audio.'},
                status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR
            )
             
        # Get AI Response
        ai_response = TutorService.get_answer(module_filename or "general", transcription)
        
        # Generate Audio Response (TTS)
        audio_url = AIClient.generate_speech_url(ai_response)
        
        return Response({
            'status': 'success',
            'data': {
                'transcription': transcription,
                'ai_response': ai_response,
                'audio_url': audio_url
            }
        })
        
    except Exception as e:
         return Response(
            {'error': str(e)},
            status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR
        )


# =============================================================================
# RECOMMENDATIONS & SPEECH
# =============================================================================

@extend_schema(
    description="Get smart course recommendations."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_recommendations(request):
    """
    Get personalized course recommendations.
    """
    try:
        from apps.courses.models import Course
        from apps.courses.selectors import list_published_courses
        
        # Use the new selector
        courses = list_published_courses()[:5]
        serializer = CourseListSerializer(courses, many=True)
        return Response({
            'status': 'success',
            'data': serializer.data
        })
    except Exception as e:
        logger.error(f"Error getting recommendations: {e}")
        return Response(
            {'error': 'Failed to generate recommendations'},
            status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@extend_schema(
    request={'application/json': {'properties': {'text': {'type': 'string'}}}},
    responses={200: {'properties': {'audio_url': {'type': 'string'}}}},
    description="Convert text to speech (TTS)."
)
@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AIChatRateThrottle])
def generate_speech(request):
    """
    Generate audio from text.
    """
    from .ai_client import AIClient
    from .schemas import GenerateSpeechSchema
    from pydantic import ValidationError
    
    try:
        validated = GenerateSpeechSchema(**request.data)
        text = validated.text
    except ValidationError as e:
         return Response(
            {'error': e.errors()},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
        
    audio_url = AIClient.generate_speech_url(text)
    
    if audio_url:
        return Response({
            'status': 'success',
            'data': {'audio_url': audio_url}
        })
    else:
        return Response(
            {'error': 'Failed to generate speech.'},
            status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR
        )


# =============================================================================
# PROCTORING & MULTIMODAL ASSESSMENT
# =============================================================================

@extend_schema(
    description="Analyze proctoring frame."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIChatRateThrottle])
def analyze_proctoring(request):
    """
    Analyze webcam frame for proctoring.
    """
    from .ai_client import AIClient
    image_file = request.FILES.get('image')
    
    if not image_file:
         return Response(
            {'error': 'Image file is required.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
        
    image_bytes = image_file.read()
    result = AIClient.analyze_proctor_frame(
        image_bytes, 
        mime_type=image_file.content_type or "image/jpeg"
    )
    
    return Response({
        'status': 'success',
        'data': result
    })


@extend_schema(
    description="Evaluate a multimodal assessment (e.g., image of student work)."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIGenerationThrottle])
def evaluate_multimodal_assessment_view(request):
    """
    Evaluate student work from an image.
    """
    from .multimodal_service import MultimodalAssessmentService
    
    image_file = request.FILES.get('image')
    subject_context = request.data.get('subject', 'General')
    
    if not image_file:
         return Response(
            {'error': 'Image file is required.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
        
    result = MultimodalAssessmentService.process_assessment_submission(
        user=request.user,
        image_file=image_file,
        subject_context=subject_context
    )
    
    if result["status"] == "success":
        return Response({
            'status': 'success',
            'data': result["evaluation"]
        })
    else:
        return Response(
            {'error': result["message"]},
            status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR
        )


# =============================================================================
# AI AGENT & ACTION ENDPOINTS
# =============================================================================

@extend_schema(
    description="Execute an Autonomous Agent Command."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIChatRateThrottle])
def execute_agent_action(request):
    """
    Agent Entry Point: "Create a course on React" -> Executes it.
    """
    command = request.data.get('command')
    if not command:
         return Response(
            {'error': 'Command is required.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
         
    from .action_service import ActionService
    result = ActionService.execute_command(request.user, command)
    
    return Response(result)


@extend_schema(
    request={'application/json': {'properties': {'goal': {'type': 'string'}}}},
    description="Generate a weekly study plan using AI Agent."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIGenerationThrottle])
def generate_study_plan(request):
    """
    Trigger the StudyPlanAgent to create a schedule.
    """
    from .agents import StudyPlanAgent
    
    goal = request.data.get('goal')
    result = StudyPlanAgent.generate_weekly_plan(request.user, goal)
    
    if "error" in result:
        return Response(result, status=drf_status.HTTP_400_BAD_REQUEST)
        
    return Response({
        "status": "success",
        "data": result
    })


@extend_schema(
    request={'application/json': {'properties': {'code': {'type': 'string'}, 'context': {'type': 'string'}}}},
    responses={200: {'properties': {'explanation': {'type': 'string'}}}},
    description="Explain a snippet of code."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AICriticRateThrottle])
def explain_code(request):
    """
    Explain the provided code snippet using the AI Tutor.
    """
    from .schemas import ExplainCodeSchema
    from pydantic import ValidationError
    
    try:
        validated = ExplainCodeSchema(**request.data)
        code = validated.code
        context = validated.context
    except ValidationError as e:
         return Response(
            {'error': e.errors()},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
        
    from .tutor_service import TutorService
    prompt = f"Explain this {context} code clearly:\n\n{code}"
    
    explanation = TutorService.get_answer("code_explanation", prompt)
    
    return Response({
        'status': 'success',
        'data': {
            'explanation': explanation
        }
    })


# =============================================================================
# ANALYTICS & CHALLENGES ENDPOINTS (Updated for new models)
# =============================================================================

@extend_schema(
    description="Get comprehensive user analytics and learning insights.",
    responses={200: {'properties': {
        'engagement_score': {'type': 'number'},
        'consistency_score': {'type': 'number'},
        'preferred_time': {'type': 'string'},
        'stats': {'type': 'object'}
    }}}
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_user_analytics(request):
    """
    Get detailed analytics for the authenticated user.
    """
    from .analytics_service import AnalyticsService
    from .models import LearnerProfile
    
    user = request.user
    
    # Get or generate insights from new LearnerProfile
    profile, created = LearnerProfile.objects.get_or_create(user=user)
    
    stats = AnalyticsService.get_user_stats(user)
    
    return Response({
        'status': 'success',
        'data': {
            'engagement_score': profile.engagement_score,
            'consistency_score': profile.consistency_score,
            'completion_rate': profile.completion_rate,
            'preferred_time': profile.preferred_time,
            'total_learning_hours': profile.total_learning_hours,
            'weekly_average_hours': profile.weekly_average_hours,
            'burnout_risk': profile.burnout_risk,
            'strength_areas': profile.strength_areas,
            'improvement_areas': profile.improvement_areas,
            'stats': stats
        }
    })


@extend_schema(
    description="Track user activity for analytics.",
    request={'application/json': {'properties': {
        'action': {'type': 'string'},
        'content_type': {'type': 'string'},
        'object_id': {'type': 'integer'},
        'duration_seconds': {'type': 'integer'},
        'session_id': {'type': 'string'},
        'metadata': {'type': 'object'}
    }}}
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def track_activity(request):
    """
    Track a user activity for analytics.
    """
    from .analytics_service import AnalyticsService
    from .models import UserEvent
    
    action = request.data.get('action')
    if not action:
        return Response(
            {'error': 'Action is required.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
    
    # Track using new UserEvent model
    event = UserEvent.log_event(
        user=request.user,
        action=action,
        duration_seconds=request.data.get('duration_seconds', 0),
        session_id=request.data.get('session_id', ''),
        metadata=request.data.get('metadata', {}),
        device_type=request.data.get('device_type', ''),
        value=request.data.get('value', ''),
    )
    
    return Response({
        'status': 'success',
        'data': {'event_id': event.id}
    })


# =============================================================================
# CHALLENGES & INTERVENTIONS (Updated for new Intervention model)
# =============================================================================

@extend_schema(
    description="Get all active challenges/interventions."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_challenges(request):
    """
    Get all active interventions with user's participation status.
    """
    from .models import Intervention, InterventionParticipant
    from django.utils import timezone
    
    now = timezone.now()
    interventions = Intervention.objects.filter(
        is_active=True,
        starts_at__lte=now,
        ends_at__gte=now
    ).order_by('-starts_at')
    
    user_participations = {
        p.intervention_id: p 
        for p in InterventionParticipant.objects.filter(
            user=request.user,
            intervention__in=interventions
        )
    }
    
    data = []
    for intervention in interventions:
        participation = user_participations.get(intervention.id)
        target = intervention.target_count or intervention.requirements.get('count', 1)
        
        data.append({
            'id': intervention.id,
            'title': intervention.title,
            'description': intervention.description,
            'type': intervention.intervention_type,
            'sub_type': intervention.sub_type,
            'difficulty': intervention.difficulty,
            'xp_reward': intervention.xp_reward,
            'starts_at': intervention.starts_at.isoformat(),
            'ends_at': intervention.ends_at.isoformat(),
            'participant_count': intervention.participant_count,
            'completion_percentage': intervention.completion_percentage,
            'requirements': intervention.requirements,
            'user_status': {
                'joined': participation is not None,
                'progress': participation.progress if participation else 0,
                'target': target,
                'is_completed': participation.is_completed if participation else False,
            }
        })
    
    return Response({
        'status': 'success',
        'data': data
    })


@extend_schema(
    description="Join an intervention/challenge."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def join_challenge(request, challenge_id):
    """
    Join a specific intervention/challenge.
    """
    from .models import Intervention, InterventionParticipant
    from django.utils import timezone
    
    try:
        intervention = Intervention.objects.get(id=challenge_id, is_active=True)
    except Intervention.DoesNotExist:
        return Response(
            {'error': 'Challenge not found or inactive.'},
            status=drf_status.HTTP_404_NOT_FOUND
        )
    
    # Check if already joined
    participant, created = InterventionParticipant.objects.get_or_create(
        user=request.user,
        intervention=intervention,
        defaults={
            'progress': 0,
            'is_completed': False,
        }
    )
    
    if not created:
        return Response({
            'status': 'success',
            'message': 'Already joined',
            'data': {
                'challenge_id': intervention.id,
                'joined_at': participant.started_at.isoformat(),
                'progress': participant.progress
            }
        })
    
    # Update participant count
    intervention.participant_count = InterventionParticipant.objects.filter(intervention=intervention).count()
    intervention.save(update_fields=['participant_count'])
    
    return Response({
        'status': 'success',
        'message': 'Joined challenge',
        'data': {
            'challenge_id': intervention.id,
            'joined_at': participant.started_at.isoformat(),
            'progress': participant.progress
        }
    })


@extend_schema(
    description="Get user's challenge/intervention statistics."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_challenge_stats(request):
    """
    Get intervention statistics for the authenticated user.
    """
    from .models import InterventionParticipant
    
    participations = InterventionParticipant.objects.filter(user=request.user)
    
    stats = {
        'total_joined': participations.count(),
        'completed': participations.filter(is_completed=True).count(),
        'in_progress': participations.filter(is_completed=False).count(),
        'total_progress': sum(p.progress for p in participations),
    }
    
    return Response({
        'status': 'success',
        'data': stats
    })


# =============================================================================
# ACTIVITY HEATMAP
# =============================================================================

@extend_schema(
    description="Get activity heat map."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_activity_heatmap(request):
    """
    Get activity data for heatmap visualization.
    Returns daily activity counts for the last 365 days.
    """
    from .models import UserEvent
    from django.db.models import Count
    from django.db.models.functions import TruncDate
    from django.utils import timezone
    from datetime import timedelta
    
    year_ago = timezone.now() - timedelta(days=365)
    
    daily_counts = UserEvent.objects.filter(
        user=request.user,
        created_at__gte=year_ago
    ).annotate(
        date=TruncDate('created_at')
    ).values('date').annotate(
        count=Count('id')
    ).order_by('date')
    
    heatmap_data = {
        item['date'].isoformat(): item['count']
        for item in daily_counts
    }
    
    return Response({
        'status': 'success',
        'data': heatmap_data
    })


# =============================================================================
# ADAPTIVE LEARNING ENGINE ENDPOINTS
# =============================================================================

@extend_schema(
    description="Assess user's current skill level across topics."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def assess_skill(request):
    """
    Get skill assessment for the authenticated user.
    """
    from .adaptive_engine import AdaptiveEngine
    
    category_id = request.query_params.get('category_id')
    engine = AdaptiveEngine(request.user)
    assessment = engine.assess_skill_level(category_id=category_id)
    
    return Response({
        'status': 'success',
        'data': assessment
    })


@extend_schema(
    description="Generate personalized learning path based on goal."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def generate_learning_path(request):
    """
    Generate a personalized learning path.
    """
    from .adaptive_engine import AdaptiveEngine
    
    goal = request.data.get('goal', 'General Learning')
    target_weeks = int(request.data.get('target_weeks', 4))
    daily_minutes = int(request.data.get('daily_minutes', 30))
    
    engine = AdaptiveEngine(request.user)
    path = engine.generate_learning_path(
        goal=goal,
        target_weeks=target_weeks,
        daily_minutes=daily_minutes
    )
    
    return Response({
        'status': 'success',
        'data': path
    })


@extend_schema(
    description="Get current active learning schedule."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_learning_schedule(request):
    """
    Get the user's current weekly learning schedule.
    """
    from .adaptive_engine import get_user_learning_path
    
    schedule = get_user_learning_path(request.user)
    
    return Response({
        'status': 'success',
        'data': schedule
    })


@extend_schema(
    description="Submit feedback to adjust learning path dynamically."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def adjust_learning_path(request):
    """
    Submit feedback to dynamically adjust the learning path.
    """
    from .adaptive_engine import AdaptiveEngine
    
    engine = AdaptiveEngine(request.user)
    adjustments = engine.adjust_path(request.data)
    
    return Response({
        'status': 'success',
        'data': adjustments
    })


@extend_schema(
    description="Identify knowledge gaps and get recommendations."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_knowledge_gaps(request):
    """
    Identify knowledge gaps based on performance patterns.
    """
    from .adaptive_engine import AdaptiveEngine
    
    engine = AdaptiveEngine(request.user)
    gaps = engine.identify_knowledge_gaps()
    
    return Response({
        'status': 'success',
        'data': gaps
    })


@extend_schema(
    description="Get items due for spaced repetition review."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_review_items(request):
    """
    Get lessons due for review based on spaced repetition.
    """
    from .adaptive_engine import AdaptiveEngine
    
    engine = AdaptiveEngine(request.user)
    items = engine.get_review_items()
    
    return Response({
        'status': 'success',
        'data': items
    })


@extend_schema(
    description="Get AI-powered personalized recommendations."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_ai_recommendations(request):
    """
    Get AI-powered learning recommendations.
    """
    from .adaptive_engine import AdaptiveEngine
    
    engine = AdaptiveEngine(request.user)
    recommendations = engine.get_ai_recommendations()
    
    return Response({
        'status': 'success',
        'data': recommendations
    })


# =============================================================================
# SMART NOTIFICATIONS ENDPOINTS
# =============================================================================

@extend_schema(
    description="Get user's smart notifications."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_notifications(request):
    """
    Get notifications for the authenticated user.
    """
    from apps.notifications.smart_notifications import SmartNotificationService
    
    unread_only = request.query_params.get('unread_only', 'false').lower() == 'true'
    limit = int(request.query_params.get('limit', 20))
    
    notifications = SmartNotificationService.get_user_notifications(
        request.user,
        unread_only=unread_only,
        limit=limit
    )
    
    unread_count = SmartNotificationService.get_unread_count(request.user)
    
    return Response({
        'status': 'success',
        'data': {
            'notifications': notifications,
            'unread_count': unread_count
        }
    })


@extend_schema(
    description="Mark a notification as read."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def mark_notification_read(request, notification_id):
    from apps.notifications.smart_notifications import SmartNotification
    
    try:
        notification = SmartNotification.objects.get(
            id=notification_id,
            user=request.user
        )
        notification.mark_read()
        
        return Response({
            'status': 'success',
            'message': 'Notification marked as read'
        })
    except SmartNotification.DoesNotExist:
        return Response({
            'status': 'error',
            'message': 'Notification not found'
        }, status=drf_status.HTTP_404_NOT_FOUND)


@extend_schema(
    description="Mark all notifications as read."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def mark_all_notifications_read(request):
    from apps.notifications.smart_notifications import SmartNotificationService
    
    SmartNotificationService.mark_all_read(request.user)
    
    return Response({
        'status': 'success',
        'message': 'All notifications marked as read'
    })


@extend_schema(
    description="Dismiss a notification."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def dismiss_notification(request, notification_id):
    from apps.notifications.smart_notifications import SmartNotification
    
    try:
        notification = SmartNotification.objects.get(
            id=notification_id,
            user=request.user
        )
        notification.dismiss()
        
        return Response({
            'status': 'success',
            'message': 'Notification dismissed'
        })
    except SmartNotification.DoesNotExist:
        return Response({
            'status': 'error',
            'message': 'Notification not found'
        }, status=drf_status.HTTP_404_NOT_FOUND)


@extend_schema(
    description="Get notification engagement statistics."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_notification_stats(request):
    from apps.notifications.smart_notifications import SmartNotificationService
    
    stats = SmartNotificationService.get_engagement_stats(request.user)
    
    return Response({
        'status': 'success',
        'data': stats
    })


@extend_schema(
    description="Generate a personalized daily challenge using AI."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AIGenerationThrottle])
def generate_daily_challenge(request):
    """
    Generate or retrieve the specific daily challenge for the user.
    """
    from .models import Intervention, InterventionParticipant
    from django.utils import timezone
    from datetime import timedelta
    import random
    
    user = request.user
    today = timezone.now().date()
    
    # Check if user already has a daily challenge
    existing = InterventionParticipant.objects.filter(
        user=user,
        intervention__intervention_type='challenge',
        intervention__sub_type='daily',
        started_at__date=today
    ).first()
    
    if existing:
        return Response({
            'status': 'success',
            'message': 'Daily challenge already active',
            'data': {'challenge_id': existing.intervention.id}
        })
    
    # Create a new dynamic challenge
    topics = ['Python', 'Django', 'Algorithms', 'System Design', 'React']
    topic = random.choice(topics)
    target = random.choice([1, 2, 3])
    
    title = f"Daily Quest: Master {topic}"
    description = f"Complete {target} lessons or quizzes related to {topic} today."
    
    intervention = Intervention.objects.create(
        user=user,
        intervention_type='challenge',
        sub_type='daily',
        title=title,
        description=description,
        difficulty='medium',
        priority='medium',
        xp_reward=150 * target,
        starts_at=timezone.now(),
        ends_at=timezone.now() + timedelta(hours=24),
        requirements={'action': 'lesson_complete', 'count': target, 'topic': topic},
        target_count=target,
    )
    
    # Auto-join
    InterventionParticipant.objects.create(user=user, intervention=intervention)
    
    return Response({
        'status': 'success',
        'message': 'Daily challenge generated',
        'data': {
            'challenge_id': intervention.id,
            'title': intervention.title,
            'xp_reward': intervention.xp_reward
        }
    })


# =============================================================================
# SESSION ADAPTATION ENDPOINTS
# =============================================================================

@extend_schema(
    description="Record attempt and get adaptive session recommendations.",
    request={'application/json': {'properties': {
        'session_id': {'type': 'string'},
        'problem_id': {'type': 'integer'},
        'is_correct': {'type': 'boolean'},
        'time_taken_ms': {'type': 'integer'},
        'difficulty': {'type': 'string'},
        'concepts': {'type': 'array'}
    }}}
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def record_session_attempt(request):
    from .session_adaptation import SessionManager
    
    session_id = request.data.get('session_id', 'default')
    adapter = SessionManager.get_or_create_session(request.user.id, session_id)
    
    result = adapter.record_attempt(
        problem_id=request.data.get('problem_id', 0),
        is_correct=request.data.get('is_correct', False),
        time_taken_ms=request.data.get('time_taken_ms', 0),
        difficulty=request.data.get('difficulty', 'EASY'),
        concepts=request.data.get('concepts', [])
    )
    
    return Response({
        'status': 'success',
        'data': result
    })


@extend_schema(
    description="Get current session summary and recommendations."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_session_summary(request):
    from .session_adaptation import SessionManager
    
    session_id = request.query_params.get('session_id', 'default')
    adapter = SessionManager.get_or_create_session(request.user.id, session_id)
    summary = adapter.get_session_summary()
    criteria = adapter.get_next_problem_criteria()
    
    return Response({
        'status': 'success',
        'data': {
            'summary': summary,
            'next_problem_criteria': criteria
        }
    })


@extend_schema(
    description="End an adaptive session and get final report."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def end_session(request):
    from .session_adaptation import SessionManager
    
    session_id = request.data.get('session_id', 'default')
    summary = SessionManager.end_session(request.user.id, session_id)
    
    if summary:
        return Response({
            'status': 'success',
            'data': summary
        })
    else:
        return Response({
            'status': 'error',
            'message': 'Session not found'
        }, status=drf_status.HTTP_404_NOT_FOUND)


@extend_schema(
    description="Get user's learned AI model representation."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_user_model(request):
    from .adaptive_engine import AdaptiveEngine
    from .models import LearnerProfile
    
    user = request.user
    engine = AdaptiveEngine(user)
    
    try:
        profile = LearnerProfile.objects.get(user=user)
    except LearnerProfile.DoesNotExist:
        profile = None
    
    return Response({
        'status': 'success',
        'data': {
            'skill_assessment': engine.assess_skill_level(),
            'learning_velocity': profile.weekly_average_hours if profile else 0,
            'engagement_score': profile.engagement_score if profile else 0.5,
            'preferred_difficulty': engine.get_recommended_difficulty(),
            'concept_mastery': engine.get_concept_mastery()
        }
    })


# =============================================================================
# KNOWLEDGE GRAPH VISUALIZATION API
# =============================================================================

@extend_schema(
    description="Get knowledge graph for visualization.",
    parameters=[
        {'name': 'filter_type', 'in': 'query', 'description': 'Filter nodes by type (Course, Module, Lesson, Category)'}
    ]
)
@api_view(['GET'])
@permission_classes([AllowAny])
def get_knowledge_graph_visualization(request):
    filter_type = request.query_params.get('filter_type')
    # Implementation would go here
    return Response({
        'status': 'success',
        'data': {
            'nodes': [],
            'edges': [],
            'message': 'Knowledge graph visualization endpoint - implementation pending'
        }
    })


# =============================================================================
# ASSESSMENT ATTEMPT MANAGEMENT
# =============================================================================

@extend_schema(
    description="Start a new assessment attempt."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def start_assessment_attempt(request, assessment_id):
    from .models import Assessment, AssessmentAttempt
    from django.utils import timezone
    import uuid
    
    try:
        assessment = Assessment.objects.get(id=assessment_id, status='published')
    except Assessment.DoesNotExist:
        return Response({'error': 'Assessment not found'}, status=drf_status.HTTP_404_NOT_FOUND)
    
    # Check max attempts
    attempt_count = AssessmentAttempt.objects.filter(user=request.user, assessment=assessment).count()
    if assessment.max_attempts > 0 and attempt_count >= assessment.max_attempts:
        return Response({'error': 'Maximum attempts reached'}, status=drf_status.HTTP_400_BAD_REQUEST)
    
    attempt_number = attempt_count + 1
    time_limit = assessment.time_limit_minutes * 60
    
    attempt = AssessmentAttempt.objects.create(
        user=request.user,
        assessment=assessment,
        session_token=f"{request.user.id}_{assessment.id}_{timezone.now().timestamp()}",
        status='in_progress',
        time_limit_seconds=time_limit,
        attempt_number=attempt_number,
    )
    
    return Response({
        'status': 'success',
        'data': {
            'attempt_id': attempt.id,
            'session_token': attempt.session_token,
            'time_limit_seconds': time_limit,
            'max_score': assessment.questions.count(),
        }
    })


@extend_schema(
    description="Submit an answer during an assessment attempt."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_assessment_answer(request, attempt_id):
    from .models import AssessmentAttempt, AssessmentAnswer, AssessmentQuestion, AssessmentChoice
    from django.utils import timezone
    
    try:
        attempt = AssessmentAttempt.objects.get(id=attempt_id, user=request.user, status='in_progress')
    except AssessmentAttempt.DoesNotExist:
        return Response({'error': 'Attempt not found'}, status=drf_status.HTTP_404_NOT_FOUND)
    
    if attempt.is_timed_out:
        attempt.status = 'expired'
        attempt.submitted_at = timezone.now()
        attempt.save(update_fields=['status', 'submitted_at'])
        return Response({'error': 'Time limit exceeded'}, status=drf_status.HTTP_400_BAD_REQUEST)
    
    question_id = request.data.get('question_id')
    selected_options = request.data.get('selected_options', [])
    text_answer = request.data.get('text_answer', '')
    
    try:
        question = AssessmentQuestion.objects.get(id=question_id, assessment=attempt.assessment)
    except AssessmentQuestion.DoesNotExist:
        return Response({'error': 'Question not found'}, status=drf_status.HTTP_404_NOT_FOUND)
    
    # Create or update answer
    answer, created = AssessmentAnswer.objects.get_or_create(
        attempt=attempt,
        question=question,
        defaults={
            'text_answer': text_answer,
            'time_spent_seconds': request.data.get('time_spent_seconds', 0),
        }
    )
    
    if not created:
        answer.text_answer = text_answer
        answer.answer_changes += 1
    
    if selected_options:
        answer.selected_options.set(selected_options)
    
    answer.answered_at = timezone.now()
    if not answer.first_answered_at:
        answer.first_answered_at = timezone.now()
    answer.save()
    
    return Response({
        'status': 'success',
        'data': {'answer_id': answer.id}
    })


@extend_schema(
    description="Submit and grade an assessment attempt."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_assessment(request, attempt_id):
    from .models import AssessmentAttempt, AssessmentAnswer
    from django.utils import timezone
    from django.db.models import Sum
    
    try:
        attempt = AssessmentAttempt.objects.get(id=attempt_id, user=request.user, status='in_progress')
    except AssessmentAttempt.DoesNotExist:
        return Response({'error': 'Attempt not found'}, status=drf_status.HTTP_404_NOT_FOUND)
    
    # Check time limit
    if attempt.is_timed_out:
        attempt.status = 'expired'
    else:
        attempt.status = 'submitted'
    
    attempt.submitted_at = timezone.now()
    attempt.time_taken_seconds = int((timezone.now() - attempt.started_at).total_seconds())
    
    # Calculate score
    answers = attempt.answers.all().select_related('question').prefetch_related('selected_options')
    total_obtained = 0
    total_marks = 0
    
    for answer in answers:
        question = answer.question
        total_marks += question.marks if hasattr(question, 'marks') else 1
        
        if question.question_type in ['mcq', 'multi_select', 'true_false']:
            correct_choices = set(question.choices.filter(is_correct=True).values_list('id', flat=True))
            selected = set(answer.selected_options.values_list('id', flat=True))
            is_correct = correct_choices == selected and len(selected) > 0
        elif question.question_type in ['numerical', 'fill_blank', 'short_answer']:
            is_correct = answer.text_answer.strip().lower() in [c.text.strip().lower() for c in question.choices.filter(is_correct=True)]
        else:
            is_correct = False  # Manual grading needed
        
        answer.is_correct = is_correct
        answer.marks_obtained = (question.marks if hasattr(question, 'marks') else 1) if is_correct else 0
        answer.save(update_fields=['is_correct', 'marks_obtained'])
        
        if is_correct:
            total_obtained += answer.marks_obtained
    
    attempt.score = total_obtained
    attempt.max_score = total_marks
    attempt.percentage = (total_obtained / total_marks * 100) if total_marks > 0 else 0
    attempt.passed = attempt.percentage >= attempt.assessment.passing_score
    attempt.save(update_fields=['status', 'submitted_at', 'time_taken_seconds', 'score', 'max_score', 'percentage', 'passed'])
    
    return Response({
        'status': 'success',
        'data': {
            'attempt_id': attempt.id,
            'score': attempt.score,
            'max_score': attempt.max_score,
            'percentage': attempt.percentage,
            'passed': attempt.passed,
        }
    })


# =============================================================================
# PROGRESS ENDPOINTS
# =============================================================================

@extend_schema(
    responses={200: 'ModuleProgressSerializer(many=True)'},
    description="Get all module progress for the authenticated user."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_all_progress(request):
    """Get all module progress for the current user."""
    from .models import AssessmentAttempt
    from .serializers import ModuleProgressSerializer
    
    # Use the new AssessmentAttempt model
    progress = AssessmentAttempt.objects.filter(user=request.user).order_by('-updated_at')
    serializer = ModuleProgressSerializer(progress, many=True)
    return Response({
        'status': 'success',
        'data': serializer.data
    })


# =============================================================================
# NOTIFICATION STATS
# =============================================================================

@extend_schema(
    description="Get notification engagement statistics."
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_notification_stats(request):
    """
    Get notification engagement statistics for the user.
    """
    from apps.notifications.smart_notifications import SmartNotificationService
    
    stats = SmartNotificationService.get_engagement_stats(request.user)
    
    return Response({
        'status': 'success',
        'data': stats
    })


# =============================================================================
# PRACTICE TEST GENERATION
# =============================================================================

@extend_schema(
    description="Generate a practice test matching the frontend AI contract."
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def generate_practice_test(request):
    """
    POST /api/v1/ai/generate-test
    Synthesizes a full practice test matching the frontend test contract.
    """
    from apps.exams.models import Exam, Topic
    from apps.test_engine.models import Test
    from apps.test_engine.serializers import TestDetailSerializer
    from .test_generation import AITestGenerationService

    data = request.data or {}
    topic_name = (data.get('topic') or data.get('topic_name') or '').strip()
    difficulty = (data.get('difficulty') or 'medium').lower()
    raw_count = data.get('count') or data.get('question_count') or 5
    try:
        count = max(1, min(int(raw_count), 50))
    except (TypeError, ValueError):
        count = 5

    mode = (data.get('mode') or 'practice').lower()
    ai_mode = (data.get('ai_mode') or 'ai_optional').lower()
    question_source = (data.get('question_source') or 'ai_generated').lower()
    time_limit = data.get('time_limit') or data.get('time_limit_minutes') or 20
    try:
        time_limit = int(time_limit)
    except (TypeError, ValueError):
        time_limit = 20

    # Resolve topic & exam
    target_topic = None
    if topic_name:
        target_topic = (
            Topic.objects.filter(name__iexact=topic_name, is_active=True).first()
            or Topic.objects.filter(name__icontains=topic_name, is_active=True).first()
        )

    if target_topic:
        exam = target_topic.subject.exam
        topic_ids = [str(target_topic.id)]
    else:
        exam_id = data.get('exam_id')
        if exam_id:
            exam = Exam.objects.filter(id=exam_id, is_active=True).first()
        else:
            exam = Exam.objects.filter(is_active=True).first()

        if not exam:
            return Response(
                {'status': 'error', 'message': 'No active exam found to generate questions for.'},
                status=drf_status.HTTP_400_BAD_REQUEST
            )
        first_subject = exam.subjects.filter(is_active=True).first()
        topic_ids = (
            list(first_subject.topics.filter(is_active=True).values_list('id', flat=True)[:1])
            if first_subject else []
        )

    service = AITestGenerationService()
    config = {
        'mode': mode,
        'difficulty': difficulty,
        'question_count': count,
        'time_limit_minutes': time_limit,
        'ai_mode': ai_mode,
        'question_source': question_source,
    }

    try:
        test = service.generate_test(
            user=request.user,
            exam_id=str(exam.id),
            topic_ids=topic_ids,
            config=config,
        )
        # Ensure test fields reflect the requested mode/difficulty/time_limit
        fields_to_update = []
        if test.mode != mode:
            test.mode = mode
            fields_to_update.append('mode')
        if test.difficulty != difficulty:
            test.difficulty = difficulty
            fields_to_update.append('difficulty')
        if test.time_limit_minutes != time_limit:
            test.time_limit_minutes = time_limit
            fields_to_update.append('time_limit_minutes')
        if test.ai_mode != ai_mode:
            test.ai_mode = ai_mode
            fields_to_update.append('ai_mode')
        if test.question_source != question_source:
            test.question_source = question_source
            fields_to_update.append('question_source')

        if fields_to_update:
            test.save(update_fields=fields_to_update)

        serializer = TestDetailSerializer(test)
        return Response({
            'status': 'success',
            'data': serializer.data
        }, status=drf_status.HTTP_201_CREATED)
    except Exception as e:
        logger.error(f"[generate_practice_test] Error: {e}", exc_info=True)
        return Response({
            'status': 'error',
            'message': f'Failed to generate test: {str(e)}'
        }, status=drf_status.HTTP_500_INTERNAL_SERVER_ERROR)


# =============================================================================
# IRT CALIBRATION ENDPOINT
# =============================================================================

@extend_schema(
    description="Run IRT calibration: estimate user ability (theta) from responses and select the next optimal question."
)
@api_view(['POST'])
@permission_classes([AllowAny])
def irt_calibrate(request):
    """
    POST /api/v1/ai/irt-calibrate/
    Accepts responses & question pool, returns estimated theta + next question.
    
    Payload:
    {
        "current_theta": 0.0,  // optional initial theta
        "responses": [{"question_id": "q1", "is_correct": true}, ...],
        "available_pool": [
            {"id": "q1", "difficulty": -1.0, "discrimination": 1.0, "guessing": 0.2},
            ...
        ]
    }
    
    Response:
    {
        "status": "success",
        "data": {
            "estimated_theta": 1.23,
            "next_question_id": "q3",
            "remaining_pool_count": 2
        }
    }
    """
    from .irt_engine import IRTEngine, QuestionItem

    data = request.data or {}
    responses = data.get('responses', [])
    pool_data = data.get('available_pool', [])

    if not isinstance(pool_data, list) or not pool_data:
        return Response(
            {'status': 'error', 'message': 'available_pool must be a non-empty list.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
    if not isinstance(responses, list):
        return Response(
            {'status': 'error', 'message': 'responses must be a list.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )
    if len(pool_data) > 2000:
        return Response(
            {'status': 'error', 'message': 'available_pool exceeds maximum size of 2000 items.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )

    # Build item map from pool
    items_map = {}
    try:
        for item_data in pool_data:
            if not isinstance(item_data, dict):
                continue
            item_id = str(item_data.get('id', '')).strip()
            if item_id:
                items_map[item_id] = QuestionItem(
                    id=item_id,
                    difficulty=float(item_data.get('difficulty', 0.0)),
                    discrimination=float(item_data.get('discrimination', 1.0)),
                    guessing=max(0.0, min(0.99, float(item_data.get('guessing', 0.0)))),
                )

        if not items_map:
            return Response(
                {'status': 'error', 'message': 'No valid items with id found in available_pool.'},
                status=drf_status.HTTP_400_BAD_REQUEST
            )

        # Estimate ability from responses
        if responses:
            estimated_theta = IRTEngine.estimate_ability(responses, items_map)
        else:
            estimated_theta = max(-3.0, min(3.0, float(data.get('current_theta', 0.0))))
    except (TypeError, ValueError):
        return Response(
            {'status': 'error', 'message': 'Invalid numeric IRT parameter in request payload.'},
            status=drf_status.HTTP_400_BAD_REQUEST
        )

    # Build remaining pool (exclude already-answered questions)
    answered_ids = {str(r.get('question_id')) for r in responses if isinstance(r, dict) and r.get('question_id') is not None}
    remaining_items = [
        item for item_id, item in items_map.items()
        if item_id not in answered_ids
    ]

    # Select next question
    next_question = IRTEngine.select_next_question(estimated_theta, remaining_items) if remaining_items else None

    return Response({
        'status': 'success',
        'data': {
            'estimated_theta': round(estimated_theta, 4),
            'next_question_id': next_question.id if next_question else None,
            'remaining_pool_count': len(remaining_items),
        }
    })
